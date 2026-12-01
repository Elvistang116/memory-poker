(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MemoryPoker = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  var SUITS = [
    { suit: "♠", red: false, name: "spades" },
    { suit: "♥", red: true, name: "hearts" },
    { suit: "♦", red: true, name: "diamonds" },
    { suit: "♣", red: false, name: "clubs" }
  ];
  var RANK_VALUE = {
    "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
    "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14
  };
  var SINGULAR = {
    14: "Ace", 13: "King", 12: "Queen", 11: "Jack",
    10: "10", 9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2"
  };
  var PLURAL = {
    14: "Aces", 13: "Kings", 12: "Queens", 11: "Jacks",
    10: "10s", 9: "9s", 8: "8s", 7: "7s", 6: "6s", 5: "5s", 4: "4s", 3: "3s", 2: "2s"
  };

  function card(rank, suit) {
    var red = suit === "♥" || suit === "♦";
    return { rank: rank, suit: suit, red: red };
  }

  function buildDeck() {
    var cards = [];
    RANKS.forEach(function (rank) {
      SUITS.forEach(function (entry) {
        cards.push({ rank: rank, suit: entry.suit, red: entry.red });
      });
    });
    return cards;
  }

  function shuffle(items, random) {
    var rng = random || Math.random;
    var list = items.slice();
    var i;
    for (i = list.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function randomOf(random) {
    return random || Math.random;
  }

  function choose(rng, list) {
    return list[Math.floor(rng() * list.length)];
  }

  function suitOf(rng) {
    return choose(rng, SUITS).suit;
  }

  function straightWindows() {
    var sets = [];
    var i;
    for (i = 0; i <= RANKS.length - 5; i += 1) sets.push(RANKS.slice(i, i + 5));
    sets.push(["A", "2", "3", "4", "5"]);
    return sets;
  }

  // A made flush uses all three community cards plus two of the same suit.
  // The two completing cards are placed in the grid, so the hand is really there.
  function planStraightFlush(rng) {
    var suit = suitOf(rng);
    var ranks = shuffle(choose(rng, straightWindows()), rng);
    return {
      community: ranks.slice(0, 3).map(function (rank) { return card(rank, suit); }),
      plant: ranks.slice(3).map(function (rank) { return card(rank, suit); }),
      singleSuit: true
    };
  }

  function planFlush(rng) {
    var suit = suitOf(rng);
    var taken = [
      choose(rng, ["2", "3", "4"]),
      choose(rng, ["7", "8", "9"]),
      choose(rng, ["Q", "K", "A"])
    ];
    var blocked = {};
    taken.forEach(function (rank) { blocked[rank] = true; });
    var extras = shuffle(RANKS.filter(function (rank) { return !blocked[rank]; }), rng);
    return {
      community: taken.map(function (rank) { return card(rank, suit); }),
      plant: extras.slice(0, 2).map(function (rank) { return card(rank, suit); }),
      singleSuit: true
    };
  }

  function planStraight(rng) {
    var ranks = shuffle(choose(rng, straightWindows()), rng);
    var communitySuits = shuffle(SUITS.map(function (entry) { return entry.suit; }), rng);
    var plantSuits = shuffle(SUITS.map(function (entry) { return entry.suit; }), rng);
    return {
      community: ranks.slice(0, 3).map(function (rank, index) { return card(rank, communitySuits[index]); }),
      plant: ranks.slice(3).map(function (rank, index) { return card(rank, plantSuits[index]); })
    };
  }

  function planFullHouse(rng) {
    var ranks = shuffle(RANKS, rng);
    var trip = ranks[0];
    var pair = ranks[1];
    var suits = shuffle(SUITS.map(function (entry) { return entry.suit; }), rng);
    return {
      community: [card(trip, suits[0]), card(trip, suits[1]), card(pair, suits[2])],
      plant: [card(trip, suits[2]), card(pair, suits[3])],
      holdOut: [card(trip, suits[3])]
    };
  }

  function planQuads(rng) {
    var ranks = shuffle(RANKS, rng);
    var quad = ranks[0];
    var side = ranks[1];
    var suits = shuffle(SUITS.map(function (entry) { return entry.suit; }), rng);
    return {
      community: [card(quad, suits[0]), card(quad, suits[1]), card(side, suits[2])],
      plant: [card(quad, suits[2]), card(quad, suits[3])]
    };
  }

  function planTrips(rng) {
    var ranks = shuffle(RANKS, rng);
    var trip = ranks[0];
    var side = ranks[1];
    var suits = shuffle(SUITS.map(function (entry) { return entry.suit; }), rng);
    return {
      community: [card(trip, suits[0]), card(trip, suits[1]), card(side, suits[2])],
      plant: [card(trip, suits[3])],
      holdOut: [card(side, suits[3])]
    };
  }

  function planRandom(rng) {
    var deck = shuffle(buildDeck(), rng);
    return { community: deck.slice(0, 3), plant: [] };
  }

  function dealRound(random) {
    var rng = randomOf(random);
    var roll = rng();
    // Same-suit boards are the minority. Most strong hands are straights,
    // full houses, quads, or trips, so the best two cards are not usually a flush.
    var plan = roll < 0.08 ? planStraightFlush(rng)
      : roll < 0.16 ? planFlush(rng)
      : roll < 0.34 ? planStraight(rng)
      : roll < 0.52 ? planFullHouse(rng)
      : roll < 0.66 ? planQuads(rng)
      : roll < 0.80 ? planTrips(rng)
      : planRandom(rng);
    var used = {};
    plan.community.concat(plan.plant, plan.holdOut || []).forEach(function (item) {
      used[item.rank + item.suit] = true;
    });
    var rest = shuffle(buildDeck().filter(function (item) {
      return !used[item.rank + item.suit];
    }), rng);
    var need = 16 - plan.plant.length;
    var filler = rest;
    if (plan.singleSuit) {
      var suit = plan.community[0].suit;
      filler = rest.filter(function (item) { return item.suit !== suit; }).concat(
        rest.filter(function (item) { return item.suit === suit; })
      );
    }
    return {
      grid: shuffle(filler.slice(0, need).concat(plan.plant), rng),
      community: shuffle(plan.community, rng)
    };
  }

  function letterFor(index) {
    if (index < 0 || index > 15) return "";
    return String.fromCharCode(65 + index);
  }

  function singular(value) {
    return SINGULAR[value] || String(value);
  }

  function plural(value) {
    return PLURAL[value] || String(value);
  }

  // Exactly 3 community cards + 2 grid cards. Ace is high, except in A-2-3-4-5.
  function evaluateFive(cards) {
    if (!cards || cards.length !== 5) {
      throw new Error("A poker hand is exactly 5 cards");
    }

    var ranks = cards.map(function (item) { return RANK_VALUE[item.rank]; });
    var suits = cards.map(function (item) { return item.suit; });
    var counts = new Map();
    ranks.forEach(function (value) {
      counts.set(value, (counts.get(value) || 0) + 1);
    });

    var groups = Array.from(counts.entries()).sort(function (a, b) {
      return b[1] - a[1] || b[0] - a[0];
    });
    var unique = Array.from(counts.keys()).sort(function (a, b) { return a - b; });
    var isFlush = suits.every(function (suit) { return suit === suits[0]; });
    var straightHigh = 0;
    if (unique.length === 5) {
      if (unique[4] - unique[0] === 4) straightHigh = unique[4];
      else if (unique.join(",") === "2,3,4,5,14") straightHigh = 5;
    }
    var desc = ranks.slice().sort(function (a, b) { return b - a; });

    function pack(category, tiebreak, name) {
      return {
        category: category,
        tiebreak: tiebreak.slice(),
        name: name,
        cards: cards.slice()
      };
    }

    if (isFlush && straightHigh) {
      if (straightHigh === 14) return pack(8, [14], "Royal Flush");
      return pack(8, [straightHigh], "Straight Flush, " + singular(straightHigh) + " high");
    }
    if (groups[0][1] === 4) {
      return pack(7, [groups[0][0], groups[1][0]], "Four of a Kind, " + plural(groups[0][0]));
    }
    if (groups[0][1] === 3 && groups[1][1] === 2) {
      return pack(6, [groups[0][0], groups[1][0]], "Full House, " + plural(groups[0][0]) + " full of " + plural(groups[1][0]));
    }
    if (isFlush) {
      return pack(5, desc, "Flush, " + singular(desc[0]) + " high");
    }
    if (straightHigh) {
      return pack(4, [straightHigh], "Straight, " + singular(straightHigh) + " high");
    }
    if (groups[0][1] === 3) {
      var tripKickers = groups.slice(1).map(function (group) { return group[0]; });
      return pack(3, [groups[0][0]].concat(tripKickers), "Three of a Kind, " + plural(groups[0][0]));
    }
    if (groups[0][1] === 2 && groups[1] && groups[1][1] === 2) {
      var highPair = Math.max(groups[0][0], groups[1][0]);
      var lowPair = Math.min(groups[0][0], groups[1][0]);
      return pack(2, [highPair, lowPair, groups[2][0]], "Two Pair, " + plural(highPair) + " and " + plural(lowPair));
    }
    if (groups[0][1] === 2) {
      var kickers = groups.slice(1).map(function (group) { return group[0]; });
      return pack(1, [groups[0][0]].concat(kickers), "Pair of " + plural(groups[0][0]));
    }
    return pack(0, desc, singular(desc[0]) + " high");
  }

  function compareHands(a, b) {
    if (a.category !== b.category) return a.category - b.category;
    var length = Math.max(a.tiebreak.length, b.tiebreak.length);
    var i;
    for (i = 0; i < length; i += 1) {
      var diff = (a.tiebreak[i] || 0) - (b.tiebreak[i] || 0);
      if (diff) return diff;
    }
    return 0;
  }

  function compareResolved(a, b) {
    if (!a && !b) return 0;
    if (!a) return -1;
    if (!b) return 1;
    return compareHands(a, b);
  }

  function bestHand(grid, community) {
    var best = null;
    var picks = null;
    var i;
    var j;
    for (i = 0; i < grid.length; i += 1) {
      for (j = i + 1; j < grid.length; j += 1) {
        var hand = evaluateFive(community.concat([grid[i], grid[j]]));
        if (!best || compareHands(hand, best) > 0) {
          best = hand;
          picks = [i, j];
        }
      }
    }
    return { hand: best, picks: picks };
  }

  return {
    RANKS: RANKS,
    SUITS: SUITS,
    card: card,
    buildDeck: buildDeck,
    shuffle: shuffle,
    dealRound: dealRound,
    letterFor: letterFor,
    evaluateFive: evaluateFive,
    compareHands: compareHands,
    compareResolved: compareResolved,
    bestHand: bestHand
  };
});
