"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const poker = require("../public/js/poker");
const { createRoomStore, START_DELAY, NEXT_HAND_DELAY } = require("../lib/room");

function fixtureDeal() {
  const community = [poker.card("A", "♠"), poker.card("K", "♠"), poker.card("Q", "♠")];
  const grid = [poker.card("J", "♠"), poker.card("10", "♠"), poker.card("2", "♥"), poker.card("3", "♣")];
  const used = new Set(community.concat(grid).map((item) => item.rank + item.suit));
  poker.buildDeck().forEach((item) => {
    if (grid.length >= 16) return;
    if (used.has(item.rank + item.suit)) return;
    grid.push(item);
  });
  return { grid, community };
}

function harness() {
  const events = [];
  const queue = [];
  let clock = 1000000;
  let deals = 0;
  const store = createRoomStore({
    onEvent(id, message) { events.push({ id, message }); },
    schedule(fn, ms) {
      const item = { fn, ms, cleared: false, ran: false };
      queue.push(item);
      return function () { item.cleared = true; };
    },
    now() { return clock; },
    dealRound() {
      deals += 1;
      return fixtureDeal();
    }
  });
  return {
    store,
    events,
    deals: () => deals,
    advance(ms) { clock += ms; },
    runNext() {
      const item = queue.find((entry) => !entry.ran && !entry.cleared);
      if (!item) throw new Error("no pending timer");
      item.ran = true;
      item.fn();
      return item.ms;
    },
    pending() {
      return queue.filter((entry) => !entry.ran && !entry.cleared);
    },
    of(id, type) {
      return events.filter((entry) => entry.id === id && entry.message.type === type).map((entry) => entry.message);
    }
  };
}

function codeFrom(h, id = 1) {
  return h.of(id, "created")[0].code;
}

function openRoom(h, extra) {
  h.store.create(1, Object.assign({
    memorize: 30,
    answer: 30,
    race: 2,
    seats: 2,
    name: "Ada"
  }, extra || {}));
  return h.of(1, "created").length ? codeFrom(h) : "";
}

function pair(h, mem, ans, race) {
  const code = openRoom(h, { memorize: mem, answer: ans, race: race, seats: 2, name: "Ada" });
  h.store.join(2, code, "Bea");
  return code;
}

test("room codes are 4 lowercase letters", () => {
  const h = harness();
  openRoom(h);
  h.store.create(2, { memorize: 30, answer: 30, race: 2, seats: 2, name: "Bea" });
  const codes = h.events.filter((entry) => entry.message.type === "created").map((entry) => entry.message.code);
  assert.equal(codes.length, 2);
  codes.forEach((code) => assert.match(code, /^[a-z]{4}$/));
  assert.notEqual(codes[0], codes[1]);
});

test("the hand starts when the second player joins a prepared room", () => {
  const h = harness();
  const code = openRoom(h, { memorize: 30, answer: 60, race: 2 });
  assert.equal(h.pending().length, 0);
  assert.equal(h.of(1, "created")[0].name, "Ada");
  assert.equal("code" in h.of(1, "lobby")[0], true);
  h.store.join(2, code, "Bea");
  assert.equal(h.pending().length, 1);
  assert.equal(h.of(1, "starting").length, 1);
  assert.equal(h.of(2, "starting").length, 1);
  assert.equal(h.runNext(), START_DELAY);
  const hostDeal = h.of(1, "memorize").at(-1);
  const guestDeal = h.of(2, "memorize").at(-1);
  assert.deepEqual(hostDeal.grid, guestDeal.grid);
  assert.equal(hostDeal.grid.length, 16);
  assert.equal("community" in hostDeal, false);
  assert.equal(hostDeal.endsAt - hostDeal.serverNow, 30000);
  assert.equal(hostDeal.race, 2);
  assert.deepEqual(hostDeal.scores, { host: 0, guest: 0 });
  assert.equal(hostDeal.gamesPlayed, 0);
  assert.equal(hostDeal.maxGames, 3);
  assert.equal(h.pending()[0].ms, 30000);
});

test("a three-player room waits until every seat is filled", () => {
  const h = harness();
  const code = openRoom(h, { seats: 3, name: "  Ada  " });
  assert.equal(h.of(1, "created")[0].name, "Ada");
  h.store.join(2, " " + code.toUpperCase() + " ", "Bea");
  assert.equal(h.pending().length, 0);
  assert.equal(h.of(2, "joined").length, 1);
  assert.equal(h.of(1, "lobby").at(-1).players.map((player) => player.name).join(","), "Ada,Bea");
  h.store.join(3, code, "Cal");
  assert.equal(h.pending()[0].ms, START_DELAY);
  assert.equal(h.of(1, "lobby").at(-1).seats, 3);
});

test("rejects bad rooms, full rooms, missing names, and bad settings", () => {
  const h = harness();
  h.store.create(1, { memorize: 30, answer: 30, race: 2, seats: 2, name: "   " });
  h.store.create(1, { memorize: 45, answer: 30, race: 2, seats: 2, name: "Ada" });
  h.store.create(1, { memorize: 30, answer: 30, race: 5, seats: 2, name: "Ada" });
  const code = openRoom(h);
  h.store.join(2, "ab", "Bea");
  h.store.join(2, "nope", "Bea");
  h.store.lookup(2, code);
  h.store.join(2, code, "");
  h.store.join(2, code, "Bea");
  h.store.join(3, code, "Cal");
  assert.equal(h.of(1, "error")[0].message, "Enter your name.");
  assert.equal(h.of(1, "error")[1].message, "Choose how many players, a memorization time, an answering time, and a match length.");
  assert.equal(h.of(1, "error")[2].message, "Choose how many players, a memorization time, an answering time, and a match length.");
  assert.equal(h.of(2, "error")[0].message, "Enter a 4-letter room code.");
  assert.equal(h.of(2, "error")[1].message, "No room with that code.");
  assert.equal(h.of(2, "room")[0].code, code);
  assert.equal(h.of(2, "error")[2].message, "Enter your name.");
  assert.equal(h.of(3, "error")[0].message, "That room is full.");
  assert.equal(h.of(1, "created").length, 1);
});

test("a guest who leaves before the deal keeps the host's room open", () => {
  const h = harness();
  const code = openRoom(h);
  h.store.join(2, code, "Bea");
  h.store.leave(2);
  assert.equal(h.pending().length, 0);
  assert.equal(h.of(1, "lobby").at(-1).guestHere, false);
  assert.equal(h.of(1, "opponent-left").length, 0);
  h.store.join(3, code, "Cal");
  assert.equal(h.of(3, "joined").length, 1);
  assert.equal(h.of(3, "joined")[0].name, "Cal");
  assert.equal(h.pending().length, 1);
});

test("the host leaving the lobby closes the room", () => {
  const h = harness();
  const code = openRoom(h, { seats: 3 });
  h.store.join(2, code, "Bea");
  h.store.leave(1);
  assert.equal(h.of(2, "opponent-left").length, 1);
  assert.equal(h.of(2, "opponent-left")[0].name, "Ada");
  h.store.join(3, code, "Cal");
  assert.equal(h.of(3, "error")[0].message, "No room with that code.");
});

test("both players get the same result, and a stronger hand wins", () => {
  const h = harness();
  pair(h, 30, 60, 2);
  h.runNext();
  assert.equal(h.runNext(), 30000);
  assert.equal(h.of(1, "answer")[0].community.length, 3);
  h.store.lock(1, [0, 1]);
  h.store.lock(2, [2, 3]);
  const host = h.of(1, "results")[0];
  const guest = h.of(2, "results")[0];
  assert.equal(host.outcome, "win");
  assert.equal(guest.outcome, "lose");
  assert.equal(host.yourHand.name, "Royal Flush");
  assert.equal(guest.yourHand.name, "Ace high");
  assert.deepEqual(host.yourPick, [0, 1]);
  assert.deepEqual(host.opponentPick, [2, 3]);
  assert.equal(h.pending().length, 1);
  assert.equal(h.pending()[0].ms, NEXT_HAND_DELAY);
  assert.equal(h.of(2, "opponent-locked").length, 1);
});

test("the same five-card result is a tie", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  h.runNext();
  h.store.lock(1, [0, 1]);
  h.store.lock(2, [0, 1]);
  assert.equal(h.of(1, "results")[0].outcome, "tie");
  assert.equal(h.of(2, "results")[0].outcome, "tie");
});

test("an unlocked pair still counts when the clock runs out", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  h.runNext();
  h.store.select(1, [0, 1]);
  h.store.select(2, [0]);
  assert.equal(h.runNext(), 30000);
  assert.equal(h.of(1, "results")[0].outcome, "win");
  assert.equal(h.of(1, "results")[0].yourHand.name, "Royal Flush");
  assert.equal(h.of(2, "results")[0].yourHand, null);
  assert.equal(h.of(2, "results")[0].outcome, "lose");
});

test("two players who pick nothing tie", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  h.runNext();
  h.runNext();
  assert.equal(h.of(1, "results")[0].outcome, "tie");
  assert.equal(h.of(1, "results")[0].yourHand, null);
  assert.equal(h.of(1, "results")[0].opponentHand, null);
});

test("locks are ignored until the answer phase", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  h.store.lock(1, [0, 1]);
  assert.equal(h.of(1, "locked").length, 0);
  assert.equal(h.of(1, "results").length, 0);
});

test("an unfinished match deals the next hand after a short pause", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  h.runNext();
  h.store.lock(1, [0, 1]);
  h.store.lock(2, [2, 3]);
  assert.equal(h.of(1, "results")[0].nextInMs, NEXT_HAND_DELAY);
  assert.equal(h.deals(), 1);
  h.store.again(1);
  h.store.again(2);
  assert.equal(h.deals(), 1);
  assert.equal(h.of(1, "again-status").length, 0);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  assert.equal(h.deals(), 2);
  assert.equal(h.of(1, "memorize").length, 2);
  assert.deepEqual(h.of(1, "memorize").at(-1).scores, { host: 1, guest: 0 });
});

function playHand(h, picks) {
  assert.equal(h.runNext(), 30000);
  Object.keys(picks).forEach((id) => {
    if (picks[id]) h.store.lock(Number(id), picks[id]);
  });
  if (h.pending().length && h.pending()[0].ms === 30000) h.runNext();
}

test("race to 2 ends the match after two hand wins and a new match resets the score", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  playHand(h, { 1: [0, 1], 2: [2, 3] });
  const first = h.of(1, "results").at(-1);
  assert.equal(first.outcome, "win");
  assert.equal(first.yourScore, 1);
  assert.equal(first.opponentScore, 0);
  assert.equal(first.seriesOver, false);
  assert.equal(first.matchOutcome, null);
  assert.equal(first.gamesPlayed, 1);
  assert.equal(first.maxGames, 3);
  assert.equal(first.nextInMs, NEXT_HAND_DELAY);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  assert.deepEqual(h.of(1, "memorize").at(-1).scores, { host: 1, guest: 0 });
  assert.equal(h.of(1, "memorize").at(-1).gamesPlayed, 1);
  playHand(h, { 1: [0, 1], 2: [2, 3] });
  const second = h.of(1, "results").at(-1);
  const guest = h.of(2, "results").at(-1);
  assert.equal(second.yourScore, 2);
  assert.equal(second.seriesOver, true);
  assert.equal(second.matchOutcome, "win");
  assert.equal(second.gamesPlayed, 2);
  assert.equal(guest.matchOutcome, "lose");
  assert.equal(guest.yourScore, 0);
  assert.equal(guest.opponentScore, 2);
  assert.equal(second.nextInMs, null);
  assert.equal(h.pending().length, 0);
  h.store.again(1);
  assert.equal(h.deals(), 2);
  h.store.again(2);
  const reset = h.of(1, "memorize").at(-1);
  assert.deepEqual(reset.scores, { host: 0, guest: 0 });
  assert.equal(reset.gamesPlayed, 0);
  assert.equal(reset.race, 2);
});

test("a tied hand scores nothing, and a level series after the last game is a match tie", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  playHand(h, { 1: [0, 1], 2: [0, 1] });
  assert.equal(h.of(1, "results").at(-1).outcome, "tie");
  assert.equal(h.of(1, "results").at(-1).yourScore, 0);
  assert.equal(h.of(1, "results").at(-1).seriesOver, false);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  playHand(h, { 1: [0, 1], 2: [0, 1] });
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  playHand(h, { 1: [2, 3], 2: [2, 3] });
  const last = h.of(1, "results").at(-1);
  assert.equal(last.yourScore, 0);
  assert.equal(last.opponentScore, 0);
  assert.equal(last.gamesPlayed, 3);
  assert.equal(last.seriesOver, true);
  assert.equal(last.matchOutcome, "tie");
  assert.equal(h.of(2, "results").at(-1).matchOutcome, "tie");
});

test("a player ahead when the series reaches its last game wins the match", () => {
  const h = harness();
  pair(h, 30, 30, 2);
  h.runNext();
  playHand(h, { 1: [0, 1], 2: [0, 1] });
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  playHand(h, { 1: [0, 1], 2: [2, 3] });
  assert.equal(h.of(1, "results").at(-1).seriesOver, false);
  assert.equal(h.of(1, "results").at(-1).yourScore, 1);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  playHand(h, { 1: [0, 1], 2: [0, 1] });
  const last = h.of(1, "results").at(-1);
  assert.equal(last.yourScore, 1);
  assert.equal(last.opponentScore, 0);
  assert.equal(last.gamesPlayed, 3);
  assert.equal(last.seriesOver, true);
  assert.equal(last.matchOutcome, "win");
  assert.equal(h.of(2, "results").at(-1).matchOutcome, "lose");
});

test("leaving during the pause between hands closes the room", () => {
  const h = harness();
  const code = pair(h, 30, 30, 2);
  h.runNext();
  h.runNext();
  h.store.lock(1, [0, 1]);
  h.store.lock(2, [2, 3]);
  assert.equal(h.pending().length, 1);
  h.store.leave(2);
  assert.equal(h.of(1, "opponent-left").length, 1);
  assert.equal(h.pending().length, 0);
  h.store.join(3, code, "Cal");
  assert.equal(h.of(3, "error")[0].message, "No room with that code.");
});

test("leaving during a hand closes the room", () => {
  const h = harness();
  const code = pair(h, 30, 30, 2);
  h.runNext();
  h.store.leave(2);
  assert.equal(h.of(1, "opponent-left").length, 1);
  assert.equal(h.pending().length, 0);
  h.store.join(3, code, "Cal");
  assert.equal(h.of(3, "error")[0].message, "No room with that code.");
});

test("three players score 3, 2, and 1, and a tie keeps the next place", () => {
  const h = harness();
  const code = openRoom(h, { seats: 3, race: 2 });
  h.store.join(2, code, "Bea");
  h.store.join(3, code, "Cal");
  h.runNext();
  playHand(h, { 1: [0, 1], 2: [4, 5], 3: [2, 3] });
  assert.deepEqual(h.of(1, "results")[0].players.map((player) => player.roundPoints), [3, 2, 1]);
  assert.equal(h.of(1, "results")[0].standings[0].name, "Ada");
  assert.equal(h.of(1, "results")[0].nextInMs, NEXT_HAND_DELAY);
  assert.equal(h.of(1, "results")[0].seriesOver, false);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  playHand(h, { 1: [0, 1], 2: [0, 1], 3: [2, 3] });
  assert.deepEqual(h.of(1, "results").at(-1).players.map((player) => player.roundPoints), [3, 3, 2]);
  assert.deepEqual(h.of(1, "results").at(-1).players.map((player) => player.total), [6, 5, 3]);
});

test("four players give tied positions the same points", () => {
  const h = harness();
  const code = openRoom(h, { seats: 4, race: 2 });
  h.store.join(2, code, "Bea");
  h.store.join(3, code, "Cal");
  assert.equal(h.pending().length, 0);
  h.store.join(4, code, "Dee");
  h.runNext();
  playHand(h, { 1: [0, 1], 2: [4, 5], 3: [4, 5], 4: [2, 3] });
  const result = h.of(1, "results")[0];
  assert.deepEqual(result.players.map((player) => player.roundPoints), [4, 3, 3, 2]);
  assert.equal(result.scoring, "points");
  assert.equal(result.seriesOver, false);
});

test("a points match plays every round, then ranks from last to first and awards prizes", () => {
  const h = harness();
  const code = openRoom(h, { seats: 3, race: 2, answer: 30 });
  h.store.join(2, code, "Bea");
  h.store.join(3, code, "Cal");
  h.runNext();

  function round(order) {
    assert.equal(h.runNext(), 30000);
    order.forEach((step) => {
      h.advance(step.wait);
      if (step.pick) h.store.lock(step.id, step.pick);
    });
    if (h.pending().some((item) => item.ms === 30000)) h.runNext();
  }

  round([
    { id: 2, wait: 80, pick: [4, 5] },
    { id: 1, wait: 400, pick: [0, 1] }
  ]);
  assert.equal(h.of(1, "results").at(-1).seriesOver, false);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  round([
    { id: 1, wait: 200, pick: [0, 1] },
    { id: 2, wait: 200, pick: [4, 5] },
    { id: 3, wait: 200, pick: [2, 3] }
  ]);
  assert.equal(h.runNext(), NEXT_HAND_DELAY);
  round([
    { id: 1, wait: 150, pick: [0, 1] },
    { id: 2, wait: 150, pick: [4, 5] },
    { id: 3, wait: 150, pick: [2, 3] }
  ]);

  const last = h.of(1, "results").at(-1);
  assert.equal(last.seriesOver, true);
  assert.equal(last.nextInMs, null);
  assert.equal(last.ceremony.length, 3);
  assert.equal(last.ceremony[0].label, "Last place");
  assert.deepEqual(last.ceremony[0].names, ["Cal"]);
  assert.equal(last.ceremony[1].label, "Second place");
  assert.deepEqual(last.ceremony[1].names, ["Bea"]);
  assert.equal(last.ceremony[2].label, "Winner");
  assert.deepEqual(last.ceremony[2].names, ["Ada"]);
  assert.deepEqual(last.awards.worst.names, ["Cal"]);
  assert.equal(last.awards.worst.hand, "No hand");
  assert.deepEqual(last.awards.flash.names, ["Bea"]);
  assert.equal(last.awards.flash.ms, 80);
  assert.deepEqual(last.awards.turtle.names, ["Cal"]);
  assert.equal(last.awards.turtle.ms, 30000);
  assert.equal(h.pending().length, 0);
  h.store.again(1);
  h.store.again(2);
  assert.equal(h.deals(), 3);
  h.store.again(3);
  assert.equal(h.deals(), 4);
  assert.deepEqual(h.of(1, "memorize").at(-1).scores, [0, 0, 0]);
});
