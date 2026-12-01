"use strict";

var poker = require("../public/js/poker");

var MEMORIZE_TIMES = [30, 60, 90];
var ANSWER_TIMES = [30, 60];
var RACES = [2, 3, 4];
var SEATS = [2, 3, 4];
var START_DELAY = 1200;
var NEXT_HAND_DELAY = 8000;
var NAME_LIMIT = 16;

function createRoomStore(options) {
  var settings = options || {};
  var onEvent = settings.onEvent || function () {};
  var schedule = settings.schedule || function (fn, ms) {
    var timer = setTimeout(fn, ms);
    return function () { clearTimeout(timer); };
  };
  var now = settings.now || function () { return Date.now(); };
  var random = settings.random || Math.random;
  var dealRound = settings.dealRound || function () { return poker.dealRound(random); };

  var rooms = new Map();
  var membership = new Map();

  function send(id, message) {
    if (id == null) return;
    onEvent(id, message);
  }

  function disarm(room) {
    if (room.cancel) room.cancel();
    room.cancel = null;
  }

  function copyCards(cards) {
    return cards.map(function (item) {
      return { rank: item.rank, suit: item.suit, red: item.red };
    });
  }

  function cleanName(raw) {
    var text = String(raw == null ? "" : raw).replace(/[\u0000-\u001F\u007F]/g, "");
    text = text.replace(/\s+/g, " ").trim();
    if (text.length > NAME_LIMIT) text = text.slice(0, NAME_LIMIT).trim();
    return text || null;
  }

  function normalizeCode(raw) {
    var code = String(raw || "").trim().toLowerCase().replace(/\s+/g, "");
    if (!/^[a-z]{4}$/.test(code)) return "";
    return code;
  }

  function filledCount(room) {
    var count = 0;
    room.roster.forEach(function (player) { if (player) count += 1; });
    return count;
  }

  function firstOpen(room) {
    var i;
    for (i = 0; i < room.roster.length; i += 1) {
      if (!room.roster[i]) return i;
    }
    return -1;
  }

  function eachPlayer(room, fn) {
    room.roster.forEach(function (player, seat) {
      if (player) fn(player, seat);
    });
  }

  function playerView(room) {
    var list = [];
    room.roster.forEach(function (player, seat) {
      if (!player) return;
      list.push({ name: player.name, seat: seat, points: room.scores[seat] });
    });
    return list;
  }

  function scoreView(room) {
    if (room.seats === 2) return { host: room.scores[0], guest: room.scores[1] };
    return room.scores.slice();
  }

  function maxGames(room) {
    return room.race * 2 - 1;
  }

  function emitLobby(room) {
    var players = playerView(room);
    var base = {
      type: "lobby",
      code: room.code,
      memorize: room.memorize,
      answer: room.answer,
      race: room.race,
      seats: room.seats,
      players: players,
      guestHere: players.length > 1,
      hostHere: !!room.roster[0],
      starting: room.starting
    };
    eachPlayer(room, function (player, seat) {
      send(player.id, Object.assign({
        role: seat === 0 ? "host" : "guest",
        seat: seat,
        name: player.name
      }, base));
    });
  }

  function makeCode() {
    var alphabet = "abcdefghijklmnopqrstuvwxyz";
    var attempt;
    for (attempt = 0; attempt < 80; attempt += 1) {
      var code = "";
      var i;
      for (i = 0; i < 4; i += 1) {
        code += alphabet[Math.floor(random() * alphabet.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  function fresh(code, hostId, spec) {
    var roster = new Array(spec.seats).fill(null);
    roster[0] = { id: hostId, name: spec.name };
    return {
      code: code,
      seats: spec.seats,
      memorize: spec.memorize,
      answer: spec.answer,
      race: spec.race,
      roster: roster,
      scores: new Array(spec.seats).fill(0),
      gamesPlayed: 0,
      seriesOver: false,
      phase: "lobby",
      starting: false,
      grid: null,
      community: null,
      selected: roster.map(function () { return []; }),
      locked: roster.map(function () { return null; }),
      again: roster.map(function () { return false; }),
      answerMs: roster.map(function () { return null; }),
      answerOpenedAt: 0,
      roundLog: [],
      cancel: null
    };
  }

  function drop(playerId) {
    var mem = membership.get(playerId);
    if (!mem) return;
    var room = rooms.get(mem.code);
    membership.delete(playerId);
    if (!room) return;
    var leaver = room.roster[mem.seat];
    var leaverName = leaver ? leaver.name : "";

    if (room.phase === "lobby" && mem.seat !== 0) {
      room.roster[mem.seat] = null;
      room.starting = false;
      disarm(room);
      emitLobby(room);
      return;
    }

    disarm(room);
    rooms.delete(room.code);
    room.roster.forEach(function (player) {
      if (!player || player.id === playerId) return;
      membership.delete(player.id);
      send(player.id, { type: "opponent-left", name: leaverName });
    });
  }

  function maybeStart(room) {
    if (room.phase !== "lobby" || room.starting) return;
    if (filledCount(room) !== room.seats) return;
    room.starting = true;
    eachPlayer(room, function (player) {
      send(player.id, { type: "starting" });
    });
    room.cancel = schedule(function () { beginMemorize(room); }, START_DELAY);
  }

  function beginMemorize(room) {
    if (!rooms.has(room.code)) return;
    disarm(room);
    if (room.seriesOver) {
      room.scores = new Array(room.seats).fill(0);
      room.gamesPlayed = 0;
      room.seriesOver = false;
      room.roundLog = [];
    }
    var dealt = dealRound();
    room.grid = dealt.grid;
    room.community = dealt.community;
    room.phase = "memorize";
    room.starting = false;
    room.selected = room.roster.map(function () { return []; });
    room.locked = room.roster.map(function () { return null; });
    room.again = room.roster.map(function () { return false; });
    room.answerMs = room.roster.map(function () { return null; });
    var duration = room.memorize * 1000;
    var serverNow = now();
    var message = {
      type: "memorize",
      grid: copyCards(room.grid),
      endsAt: serverNow + duration,
      serverNow: serverNow,
      memorizeSeconds: room.memorize,
      answerSeconds: room.answer,
      race: room.race,
      seats: room.seats,
      scoring: room.seats === 2 ? "race" : "points",
      scores: scoreView(room),
      players: playerView(room),
      gamesPlayed: room.gamesPlayed,
      maxGames: maxGames(room)
    };
    eachPlayer(room, function (player, seat) {
      send(player.id, Object.assign({ seat: seat }, message));
    });
    room.cancel = schedule(function () { beginAnswer(room); }, duration);
  }

  function beginAnswer(room) {
    if (!rooms.has(room.code) || room.phase !== "memorize") return;
    disarm(room);
    room.phase = "answer";
    room.answerOpenedAt = now();
    room.answerMs = room.roster.map(function () { return null; });
    var duration = room.answer * 1000;
    var serverNow = now();
    var message = {
      type: "answer",
      community: copyCards(room.community),
      endsAt: serverNow + duration,
      serverNow: serverNow,
      answerSeconds: room.answer
    };
    eachPlayer(room, function (player) {
      send(player.id, message);
    });
    room.cancel = schedule(function () { finish(room); }, duration);
  }

  function context(playerId) {
    var mem = membership.get(playerId);
    if (!mem) return null;
    var room = rooms.get(mem.code);
    if (!room) return null;
    return { room: room, seat: mem.seat };
  }

  function cleanIndices(value) {
    if (!Array.isArray(value) || value.length > 2) return null;
    var out = [];
    var i;
    for (i = 0; i < value.length; i += 1) {
      var item = value[i];
      if (!Number.isInteger(item) || item < 0 || item > 15) return null;
      if (out.indexOf(item) !== -1) return null;
      out.push(item);
    }
    return out;
  }

  function resolvePick(room, seat) {
    if (room.locked[seat]) return room.locked[seat].slice();
    var selected = room.selected[seat];
    if (selected && selected.length === 2) return selected.slice();
    return null;
  }

  function handFrom(room, pick) {
    if (!pick) return null;
    var cards = room.community.concat(pick.map(function (index) { return room.grid[index]; }));
    return poker.evaluateFive(cards);
  }

  function handPayload(evaluated) {
    if (!evaluated) return null;
    return { name: evaluated.name, category: evaluated.category };
  }

  function placePoints(evals) {
    var order = evals.map(function (_, index) { return index; });
    order.sort(function (a, b) { return poker.compareResolved(evals[b], evals[a]); });
    var groups = [];
    order.forEach(function (index) {
      var last = groups[groups.length - 1];
      if (last && poker.compareResolved(evals[last[0]], evals[index]) === 0) last.push(index);
      else groups.push([index]);
    });
    var points = evals.map(function () { return 0; });
    groups.forEach(function (group, groupIndex) {
      var value = evals.length - groupIndex;
      group.forEach(function (index) { points[index] = value; });
    });
    return points;
  }

  function standingsOf(room) {
    var rows = [];
    room.roster.forEach(function (player, seat) {
      if (!player) return;
      rows.push({ name: player.name, seat: seat, points: room.scores[seat] });
    });
    rows.sort(function (a, b) {
      if (b.points !== a.points) return b.points - a.points;
      return a.seat - b.seat;
    });
    var rank = 0;
    rows.forEach(function (row, index) {
      if (index === 0 || row.points !== rows[index - 1].points) rank = index + 1;
      row.rank = rank;
    });
    return rows;
  }

  function placeLabel(ahead, groupSize, seats) {
    if (ahead === 0) return groupSize > 1 ? "Winners" : "Winner";
    if (ahead + groupSize === seats) return "Last place";
    if (ahead === 1) return "Second place";
    if (ahead === 2) return "Third place";
    return "Place " + (ahead + 1);
  }

  function ceremonyOf(room) {
    var rows = [];
    room.roster.forEach(function (player, seat) {
      rows.push({ name: player.name, seat: seat, points: room.scores[seat] });
    });
    rows.sort(function (a, b) {
      if (a.points !== b.points) return a.points - b.points;
      return a.seat - b.seat;
    });
    var groups = [];
    rows.forEach(function (row) {
      var last = groups[groups.length - 1];
      if (last && last[0].points === row.points) last.push(row);
      else groups.push([row]);
    });
    return groups.map(function (group) {
      var ahead = 0;
      room.scores.forEach(function (points) {
        if (points > group[0].points) ahead += 1;
      });
      return {
        label: placeLabel(ahead, group.length, room.seats),
        names: group.map(function (row) { return row.name; }),
        points: group[0].points
      };
    });
  }

  function namesFrom(room, seats) {
    return seats.map(function (seat) { return room.roster[seat].name; });
  }

  function awardsOf(room) {
    var worstEval;
    var worstSeats = [];
    var bestTime = Infinity;
    var flashSeats = [];
    var slowest = -1;
    var turtleSeats = [];
    room.roundLog.forEach(function (round) {
      round.evals.forEach(function (evaluated, seat) {
        if (worstEval === undefined || poker.compareResolved(evaluated, worstEval) < 0) {
          worstEval = evaluated;
          worstSeats = [seat];
        } else if (poker.compareResolved(evaluated, worstEval) === 0 && worstSeats.indexOf(seat) === -1) {
          worstSeats.push(seat);
        }
      });
      round.times.forEach(function (ms, seat) {
        if (round.locked[seat]) {
          if (ms < bestTime) {
            bestTime = ms;
            flashSeats = [seat];
          } else if (ms === bestTime && flashSeats.indexOf(seat) === -1) flashSeats.push(seat);
        }
        if (ms > slowest) {
          slowest = ms;
          turtleSeats = [seat];
        } else if (ms === slowest && turtleSeats.indexOf(seat) === -1) turtleSeats.push(seat);
      });
    });
    return {
      worst: { names: namesFrom(room, worstSeats), hand: worstEval ? worstEval.name : "No hand" },
      flash: { names: namesFrom(room, flashSeats), ms: flashSeats.length ? bestTime : null },
      turtle: { names: namesFrom(room, turtleSeats), ms: slowest < 0 ? null : slowest }
    };
  }

  function outcomeFor(seat, cmp) {
    if (cmp === 0) return "tie";
    var hostWins = cmp > 0;
    if (seat === 0) return hostWins ? "win" : "lose";
    return hostWins ? "lose" : "win";
  }

  function matchOutcomeFor(room, seat) {
    if (!room.seriesOver) return null;
    if (room.seats === 2) {
      var yours = room.scores[seat];
      var theirs = room.scores[seat === 0 ? 1 : 0];
      if (yours === theirs) return "tie";
      return yours > theirs ? "win" : "lose";
    }
    var best = Math.max.apply(null, room.scores);
    var leaders = room.scores.filter(function (points) { return points === best; }).length;
    if (room.scores[seat] < best) return "lose";
    return leaders > 1 ? "tie" : "win";
  }

  function finish(room) {
    if (!rooms.has(room.code) || room.phase !== "answer") return;
    disarm(room);
    room.phase = "results";
    var picks = [];
    var evals = [];
    var lockedFlags = room.answerMs.map(function (ms) { return ms != null; });
    var seat;
    for (seat = 0; seat < room.seats; seat += 1) {
      picks[seat] = resolvePick(room, seat);
      evals[seat] = handFrom(room, picks[seat]);
      if (room.answerMs[seat] == null) room.answerMs[seat] = room.answer * 1000;
    }
    room.roundLog.push({
      evals: evals.slice(),
      times: room.answerMs.slice(),
      locked: lockedFlags
    });

    var cmp = 0;
    var roundPoints = null;
    if (room.seats === 2) {
      cmp = poker.compareResolved(evals[0], evals[1]);
      if (cmp > 0) room.scores[0] += 1;
      else if (cmp < 0) room.scores[1] += 1;
    } else {
      roundPoints = placePoints(evals);
      roundPoints.forEach(function (points, index) { room.scores[index] += points; });
    }
    room.gamesPlayed += 1;
    var cap = maxGames(room);
    if (room.seats === 2) {
      room.seriesOver = room.scores[0] >= room.race || room.scores[1] >= room.race || room.gamesPlayed >= cap;
    } else {
      room.seriesOver = room.gamesPlayed >= cap;
    }
    var standings = room.seats === 2 ? null : standingsOf(room);
    var ceremony = room.seriesOver && room.seats > 2 ? ceremonyOf(room) : null;
    var awards = ceremony ? awardsOf(room) : null;
    var grid = copyCards(room.grid);
    var community = copyCards(room.community);

    eachPlayer(room, function (player, index) {
      var other = index === 0 ? 1 : 0;
      var message = {
        type: "results",
        scoring: room.seats === 2 ? "race" : "points",
        seats: room.seats,
        seat: index,
        yourName: player.name,
        yourPick: picks[index],
        yourHand: handPayload(evals[index]),
        grid: grid,
        community: community,
        gamesPlayed: room.gamesPlayed,
        race: room.race,
        maxGames: cap,
        seriesOver: room.seriesOver,
        matchOutcome: matchOutcomeFor(room, index),
        nextInMs: room.seriesOver ? null : NEXT_HAND_DELAY,
        scores: scoreView(room)
      };
      if (room.seats === 2) {
        message.outcome = outcomeFor(index, cmp);
        message.opponentPick = picks[other];
        message.opponentHand = handPayload(evals[other]);
        message.yourScore = room.scores[index];
        message.opponentScore = room.scores[other];
      } else {
        var top = Math.max.apply(null, roundPoints);
        var leaders = roundPoints.filter(function (points) { return points === top; }).length;
        message.outcome = roundPoints[index] < top ? "lose" : (leaders > 1 ? "tie" : "win");
        message.roundPoints = roundPoints[index];
        message.yourScore = room.scores[index];
        message.standings = standings;
        message.players = room.roster.map(function (entrant, entrantSeat) {
          return {
            name: entrant.name,
            seat: entrantSeat,
            pick: picks[entrantSeat],
            hand: handPayload(evals[entrantSeat]),
            roundPoints: roundPoints[entrantSeat],
            total: room.scores[entrantSeat]
          };
        });
        message.ceremony = ceremony;
        message.awards = awards;
      }
      send(player.id, message);
    });
    if (!room.seriesOver) {
      room.cancel = schedule(function () { beginMemorize(room); }, NEXT_HAND_DELAY);
    }
  }

  function emitAgain(room) {
    var readyCount = 0;
    room.again.forEach(function (ready, seat) {
      if (room.roster[seat] && ready) readyCount += 1;
    });
    eachPlayer(room, function (player, seat) {
      var otherReady = false;
      if (room.seats === 2) otherReady = !!room.again[seat === 0 ? 1 : 0];
      send(player.id, {
        type: "again-status",
        youReady: !!room.again[seat],
        opponentReady: otherReady,
        readyCount: readyCount,
        total: room.seats
      });
    });
  }

  function roomOpened(room) {
    return room.phase !== "lobby" || room.starting || filledCount(room) >= room.seats;
  }

  function rejectClosed(playerId, room) {
    if (!room) {
      send(playerId, { type: "error", message: "No room with that code." });
      return true;
    }
    if (filledCount(room) >= room.seats) {
      send(playerId, { type: "error", message: "That room is full." });
      return true;
    }
    if (room.phase !== "lobby" || room.starting) {
      send(playerId, { type: "error", message: "That game has already started." });
      return true;
    }
    return false;
  }

  function parseCreate(raw) {
    var spec = raw || {};
    var name = cleanName(spec.name);
    if (!name) return { error: "Enter your name." };
    if (SEATS.indexOf(spec.seats) === -1 || MEMORIZE_TIMES.indexOf(spec.memorize) === -1 || ANSWER_TIMES.indexOf(spec.answer) === -1 || RACES.indexOf(spec.race) === -1) {
      return { error: "Choose how many players, a memorization time, an answering time, and a match length." };
    }
    return {
      name: name,
      seats: spec.seats,
      memorize: spec.memorize,
      answer: spec.answer,
      race: spec.race
    };
  }

  return {
    create: function (playerId, raw) {
      var spec = parseCreate(raw);
      if (spec.error) {
        send(playerId, { type: "error", message: spec.error });
        return;
      }
      drop(playerId);
      var code = makeCode();
      if (!code) {
        send(playerId, { type: "error", message: "Could not open a room. Try again." });
        return;
      }
      var room = fresh(code, playerId, spec);
      rooms.set(code, room);
      membership.set(playerId, { code: code, seat: 0 });
      send(playerId, {
        type: "created",
        code: code,
        role: "host",
        name: spec.name,
        seat: 0,
        seats: spec.seats,
        memorize: spec.memorize,
        answer: spec.answer,
        race: spec.race,
        players: playerView(room)
      });
      emitLobby(room);
    },

    lookup: function (playerId, raw) {
      var code = normalizeCode(raw);
      if (!code) {
        send(playerId, { type: "error", message: "Enter a 4-letter room code." });
        return;
      }
      var room = rooms.get(code);
      if (rejectClosed(playerId, room)) return;
      send(playerId, {
        type: "room",
        code: code,
        seats: room.seats,
        memorize: room.memorize,
        answer: room.answer,
        race: room.race,
        players: playerView(room)
      });
    },

    join: function (playerId, raw, nameRaw) {
      var code = normalizeCode(raw);
      if (!code) {
        send(playerId, { type: "error", message: "Enter a 4-letter room code." });
        return;
      }
      var existing = membership.get(playerId);
      if (existing && existing.code === code) {
        send(playerId, { type: "error", message: "You are already in this room." });
        return;
      }
      var room = rooms.get(code);
      if (rejectClosed(playerId, room)) return;
      var name = cleanName(nameRaw);
      if (!name) {
        send(playerId, { type: "error", message: "Enter your name." });
        return;
      }
      if (existing) drop(playerId);
      room = rooms.get(code);
      if (!room || roomOpened(room)) {
        send(playerId, { type: "error", message: "That room is no longer open." });
        return;
      }
      var seat = firstOpen(room);
      room.roster[seat] = { id: playerId, name: name };
      membership.set(playerId, { code: code, seat: seat });
      send(playerId, {
        type: "joined",
        code: code,
        role: "guest",
        name: name,
        seat: seat,
        seats: room.seats,
        memorize: room.memorize,
        answer: room.answer,
        race: room.race,
        players: playerView(room)
      });
      emitLobby(room);
      maybeStart(room);
    },

    select: function (playerId, indices) {
      var ctx = context(playerId);
      if (!ctx || ctx.room.phase !== "answer" || ctx.room.locked[ctx.seat]) return;
      var clean = cleanIndices(indices);
      if (!clean) return;
      ctx.room.selected[ctx.seat] = clean;
    },

    lock: function (playerId, indices) {
      var ctx = context(playerId);
      if (!ctx || ctx.room.phase !== "answer" || ctx.room.locked[ctx.seat]) return;
      var clean = cleanIndices(indices);
      if (!clean || clean.length !== 2) {
        send(playerId, { type: "error", message: "Choose two cards." });
        return;
      }
      var room = ctx.room;
      room.locked[ctx.seat] = clean;
      room.selected[ctx.seat] = clean.slice();
      room.answerMs[ctx.seat] = Math.max(0, now() - room.answerOpenedAt);
      send(playerId, { type: "locked" });
      var lockedCount = room.locked.filter(function (pick) { return !!pick; }).length;
      eachPlayer(room, function (player, seat) {
        if (seat === ctx.seat) return;
        send(player.id, {
          type: "opponent-locked",
          name: room.roster[ctx.seat].name,
          lockedCount: lockedCount,
          seats: room.seats
        });
      });
      if (lockedCount === room.seats) finish(room);
    },

    again: function (playerId) {
      var ctx = context(playerId);
      if (!ctx || ctx.room.phase !== "results" || !ctx.room.seriesOver) return;
      ctx.room.again[ctx.seat] = true;
      emitAgain(ctx.room);
      var allReady = ctx.room.again.every(function (ready, seat) {
        return !ctx.room.roster[seat] || ready;
      });
      if (allReady) beginMemorize(ctx.room);
    },

    leave: function (playerId) {
      drop(playerId);
    }
  };
}

module.exports = {
  createRoomStore: createRoomStore,
  START_DELAY: START_DELAY,
  NEXT_HAND_DELAY: NEXT_HAND_DELAY
};
