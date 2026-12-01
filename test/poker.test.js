"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const poker = require("../public/js/poker");

const card = poker.card;

function key(item) {
  return item.rank + item.suit;
}

test("deck has 52 unique cards", () => {
  const deck = poker.buildDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map(key)).size, 52);
  assert.equal(deck.filter((item) => item.red).length, 26);
});

test("a round deals 16 grid cards and 3 different community cards", () => {
  const dealt = poker.dealRound();
  const keys = dealt.grid.concat(dealt.community).map(key);
  assert.equal(dealt.grid.length, 16);
  assert.equal(dealt.community.length, 3);
  assert.equal(new Set(keys).size, 19);
});

function rngFrom(seed) {
  let state = seed >>> 0;
  return function () {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test("the best hand is not usually one suit", () => {
  const deals = 500;
  let monotone = 0;
  let suitedBest = 0;
  let straightFlush = 0;
  let flush = 0;
  let fullHouse = 0;
  let quads = 0;
  let straight = 0;
  let ordinary = 0;
  const suitCounts = { "♠": 0, "♥": 0, "♦": 0, "♣": 0 };
  const rng = rngFrom(20261116);
  for (let n = 0; n < deals; n += 1) {
    const dealt = poker.dealRound(rng);
    const keys = dealt.grid.concat(dealt.community).map(key);
    assert.equal(new Set(keys).size, 19);
    const suits = new Set(dealt.community.map((item) => item.suit));
    if (suits.size === 1) {
      monotone += 1;
      suitCounts[dealt.community[0].suit] += 1;
    }
    const best = poker.bestHand(dealt.grid, dealt.community).hand.category;
    if (best === 8 || best === 5) suitedBest += 1;
    if (best < 4) ordinary += 1;
    if (best === 8) straightFlush += 1;
    if (best === 5) flush += 1;
    if (best === 6) fullHouse += 1;
    if (best === 7) quads += 1;
    if (best === 4) straight += 1;
  }
  assert.ok(monotone / deals < 0.3, "monotone " + monotone);
  assert.ok(suitedBest / deals < 0.3, "suited best " + suitedBest);
  assert.ok(straightFlush > 0, "straight flush");
  assert.ok(flush > 0, "flush");
  assert.ok(fullHouse > 0, "full house");
  assert.ok(quads > 0, "quads");
  assert.ok(straight > 0, "straight");
  assert.ok(ordinary > 0, "ordinary " + ordinary);
  Object.keys(suitCounts).forEach((suit) => {
    assert.ok(suitCounts[suit] > 0, "missing suit " + suit);
  });
});

test("letters run from A through P", () => {
  assert.equal(poker.letterFor(0), "A");
  assert.equal(poker.letterFor(15), "P");
  assert.equal(poker.letterFor(16), "");
});

test("hand names and rankings", () => {
  const royal = poker.evaluateFive([
    card("A", "♠"), card("K", "♠"), card("Q", "♠"), card("J", "♠"), card("10", "♠")
  ]);
  const kingFlush = poker.evaluateFive([
    card("K", "♥"), card("Q", "♥"), card("J", "♥"), card("10", "♥"), card("9", "♥")
  ]);
  const steelWheel = poker.evaluateFive([
    card("A", "♣"), card("2", "♣"), card("3", "♣"), card("4", "♣"), card("5", "♣")
  ]);
  const quads = poker.evaluateFive([
    card("9", "♠"), card("9", "♥"), card("9", "♦"), card("9", "♣"), card("K", "♠")
  ]);
  const acesFull = poker.evaluateFive([
    card("A", "♠"), card("A", "♥"), card("A", "♦"), card("K", "♠"), card("K", "♥")
  ]);
  const kingsFull = poker.evaluateFive([
    card("K", "♠"), card("K", "♥"), card("K", "♦"), card("A", "♠"), card("A", "♥")
  ]);
  const flush = poker.evaluateFive([
    card("A", "♠"), card("9", "♠"), card("4", "♠"), card("3", "♠"), card("2", "♠")
  ]);
  const broadway = poker.evaluateFive([
    card("A", "♠"), card("K", "♥"), card("Q", "♦"), card("J", "♣"), card("10", "♠")
  ]);
  const nineStraight = poker.evaluateFive([
    card("9", "♠"), card("8", "♥"), card("7", "♦"), card("6", "♣"), card("5", "♠")
  ]);
  const wheel = poker.evaluateFive([
    card("A", "♠"), card("2", "♥"), card("3", "♦"), card("4", "♣"), card("5", "♠")
  ]);
  const sixStraight = poker.evaluateFive([
    card("6", "♠"), card("5", "♥"), card("4", "♦"), card("3", "♣"), card("2", "♠")
  ]);
  const queens = poker.evaluateFive([
    card("Q", "♠"), card("Q", "♥"), card("Q", "♦"), card("8", "♣"), card("3", "♠")
  ]);
  const jacks = poker.evaluateFive([
    card("J", "♠"), card("J", "♥"), card("J", "♦"), card("A", "♣"), card("K", "♠")
  ]);
  const acesAndKings = poker.evaluateFive([
    card("A", "♠"), card("A", "♥"), card("K", "♠"), card("K", "♥"), card("Q", "♦")
  ]);
  const acesAndKingsLow = poker.evaluateFive([
    card("A", "♣"), card("A", "♦"), card("K", "♣"), card("K", "♦"), card("J", "♥")
  ]);
  const pairAcesKing = poker.evaluateFive([
    card("A", "♠"), card("A", "♥"), card("K", "♠"), card("Q", "♦"), card("2", "♣")
  ]);
  const pairAcesQueen = poker.evaluateFive([
    card("A", "♣"), card("A", "♦"), card("Q", "♠"), card("J", "♦"), card("10", "♣")
  ]);
  const aceHigh = poker.evaluateFive([
    card("A", "♠"), card("K", "♥"), card("9", "♦"), card("4", "♣"), card("2", "♠")
  ]);
  const kingHigh = poker.evaluateFive([
    card("K", "♠"), card("Q", "♥"), card("9", "♦"), card("4", "♣"), card("2", "♠")
  ]);

  assert.equal(royal.name, "Royal Flush");
  assert.equal(kingFlush.name, "Straight Flush, King high");
  assert.equal(steelWheel.name, "Straight Flush, 5 high");
  assert.equal(quads.name, "Four of a Kind, 9s");
  assert.equal(acesFull.name, "Full House, Aces full of Kings");
  assert.equal(flush.name, "Flush, Ace high");
  assert.equal(broadway.name, "Straight, Ace high");
  assert.equal(wheel.name, "Straight, 5 high");
  assert.equal(queens.name, "Three of a Kind, Queens");
  assert.equal(acesAndKings.name, "Two Pair, Aces and Kings");
  assert.equal(pairAcesKing.name, "Pair of Aces");
  assert.equal(aceHigh.name, "Ace high");

  assert.ok(poker.compareHands(royal, kingFlush) > 0);
  assert.ok(poker.compareHands(kingFlush, steelWheel) > 0);
  assert.ok(poker.compareHands(steelWheel, quads) > 0);
  assert.ok(poker.compareHands(quads, acesFull) > 0);
  assert.ok(poker.compareHands(acesFull, kingsFull) > 0);
  assert.ok(poker.compareHands(kingsFull, flush) > 0);
  assert.ok(poker.compareHands(flush, broadway) > 0);
  assert.ok(poker.compareHands(broadway, nineStraight) > 0);
  assert.ok(poker.compareHands(sixStraight, wheel) > 0);
  assert.ok(poker.compareHands(queens, jacks) > 0);
  assert.ok(poker.compareHands(acesAndKings, acesAndKingsLow) > 0);
  assert.ok(poker.compareHands(pairAcesKing, pairAcesQueen) > 0);
  assert.ok(poker.compareHands(aceHigh, kingHigh) > 0);
  assert.equal(poker.compareHands(royal, poker.evaluateFive(royal.cards.slice())), 0);
});

test("a pair is not a straight", () => {
  const hand = poker.evaluateFive([
    card("A", "♠"), card("K", "♥"), card("Q", "♦"), card("J", "♣"), card("J", "♥")
  ]);
  assert.equal(hand.category, 1);
  assert.equal(hand.name, "Pair of Jacks");
});

test("incomplete hands lose to a made hand and tie each other", () => {
  const made = poker.evaluateFive([
    card("2", "♠"), card("7", "♥"), card("9", "♦"), card("J", "♣"), card("K", "♠")
  ]);
  assert.equal(poker.compareResolved(null, null), 0);
  assert.ok(poker.compareResolved(null, made) < 0);
  assert.ok(poker.compareResolved(made, null) > 0);
});

test("best hand finds the royal on the grid", () => {
  const community = [card("A", "♠"), card("K", "♠"), card("Q", "♠")];
  const grid = [
    card("J", "♠"), card("10", "♠"), card("2", "♥"), card("3", "♣")
  ];
  const used = new Set(community.concat(grid).map(key));
  poker.buildDeck().forEach((item) => {
    if (grid.length >= 16) return;
    if (used.has(key(item))) return;
    grid.push(item);
  });
  const best = poker.bestHand(grid, community);
  assert.equal(best.hand.name, "Royal Flush");
  assert.deepEqual(best.picks, [0, 1]);
});

test("best hand is at least as strong as every other pair", () => {
  let n;
  for (n = 0; n < 30; n += 1) {
    const dealt = poker.dealRound();
    const best = poker.bestHand(dealt.grid, dealt.community);
    let i;
    let j;
    for (i = 0; i < 16; i += 1) {
      for (j = i + 1; j < 16; j += 1) {
        const hand = poker.evaluateFive(dealt.community.concat([dealt.grid[i], dealt.grid[j]]));
        assert.ok(poker.compareHands(best.hand, hand) >= 0);
      }
    }
  }
});

test("evaluateFive rejects a hand that is not 5 cards", () => {
  assert.throws(() => poker.evaluateFive([card("A", "♠")]), /5 cards/);
});
