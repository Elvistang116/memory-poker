(function () {
  "use strict";

  var SUIT_NAMES = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
  var RANK_NAMES = {
    A: "Ace", K: "King", Q: "Queen", J: "Jack",
    "10": "10", "9": "9", "8": "8", "7": "7", "6": "6",
    "5": "5", "4": "4", "3": "3", "2": "2"
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatClock(ms) {
    var safe = Math.max(0, Math.ceil(ms / 1000));
    var minutes = Math.floor(safe / 60);
    var remain = safe % 60;
    return minutes + ":" + (remain < 10 ? "0" : "") + remain;
  }

  function timeLabel(seconds) {
    if (seconds === 30) return "30s";
    if (seconds === 60) return "1 min";
    if (seconds === 90) return "1.5 min";
    return "";
  }

  function cardLabel(card, options) {
    if (options.label) return options.label;
    var letter = options.letter ? "Card " + options.letter : "Card";
    if (!card) return letter + ", face down";
    if (!options.up) return letter + ", face down";
    var rank = RANK_NAMES[card.rank] || card.rank;
    var suit = SUIT_NAMES[card.suit] || "unknown suit";
    return letter + ", " + rank + " of " + suit;
  }

  var PIP_LAYOUTS = {
    A: [[50, 50, "ace"]],
    "2": [[50, 28], [50, 74, "flip"]],
    "3": [[50, 26], [50, 50], [50, 76, "flip"]],
    "4": [[32, 26], [68, 26], [32, 74, "flip"], [68, 74, "flip"]],
    "5": [[32, 24], [68, 24], [50, 50], [32, 76, "flip"], [68, 76, "flip"]],
    "6": [[32, 22], [68, 22], [32, 50], [68, 50], [32, 78, "flip"], [68, 78, "flip"]],
    "7": [[32, 20], [68, 20], [50, 36], [32, 52], [68, 52], [32, 80, "flip"], [68, 80, "flip"]],
    "8": [[32, 20], [68, 20], [32, 39], [68, 39], [32, 61, "flip"], [68, 61, "flip"], [32, 80, "flip"], [68, 80, "flip"]],
    "9": [[32, 18], [68, 18], [32, 35], [68, 35], [50, 50], [32, 65, "flip"], [68, 65, "flip"], [32, 82, "flip"], [68, 82, "flip"]],
    "10": [[32, 17], [68, 17], [50, 30], [32, 38], [68, 38], [32, 62, "flip"], [68, 62, "flip"], [50, 70, "flip"], [32, 83, "flip"], [68, 83, "flip"]]
  };

  function corner(card, place) {
    var wrap = el("span", "card-corner " + place);
    wrap.appendChild(el("span", "rank" + (card.rank === "10" ? " is-ten" : ""), card.rank));
    wrap.appendChild(el("span", "suit", card.suit));
    return wrap;
  }

  function pipField(card) {
    var field = el("span", "pip-field");
    var spots = PIP_LAYOUTS[card.rank];
    if (!spots) return field;
    spots.forEach(function (spot) {
      var pip = el("span", "pip" + (spot[2] ? " is-" + spot[2] : ""), card.suit);
      pip.style.left = spot[0] + "%";
      pip.style.top = spot[1] + "%";
      field.appendChild(pip);
    });
    return field;
  }

  function courtFace(card) {
    var frame = el("span", "court");
    frame.appendChild(el("span", "court-rank", card.rank));
    frame.appendChild(el("span", "court-suit", card.suit));
    return frame;
  }

  function renderCard(card, options) {
    var opts = options || {};
    var node = document.createElement(opts.static ? "div" : "button");
    if (!opts.static) node.type = "button";
    node.className = "card" + (card && card.red ? " tone-red" : "");
    if (opts.up) node.classList.add("is-up");
    if (opts.letter) node.dataset.letter = opts.letter;
    if (card) {
      node.dataset.rank = card.rank;
      node.dataset.suit = card.suit;
    }

    var inner = el("span", "card-inner");
    var back = el("span", "card-face card-back");
    if (opts.letter) back.appendChild(el("span", "back-letter", opts.letter));
    else back.appendChild(el("span", "back-mark", "♠"));

    var front = el("span", "card-face card-front");
    if (card) {
      front.appendChild(corner(card, "top"));
      if (card.rank === "J" || card.rank === "Q" || card.rank === "K") front.appendChild(courtFace(card));
      else front.appendChild(pipField(card));
      front.appendChild(corner(card, "bottom"));
      if (opts.letter) front.appendChild(el("span", "front-letter", opts.letter));
    }
    inner.append(back, front);
    node.appendChild(inner);
    node.setAttribute(opts.static ? "role" : "aria-label", opts.static ? "img" : cardLabel(card, opts));
    if (opts.static) node.setAttribute("aria-label", cardLabel(card, Object.assign({}, opts, { up: true })));
    else node.setAttribute("aria-pressed", "false");
    return node;
  }

  function renderHand(container, title, cards, name) {
    container.replaceChildren();
    container.hidden = false;
    container.appendChild(el("h2", "hand-title", title));
    var row = el("div", "hand-cards");
    (cards || []).forEach(function (card) {
      row.appendChild(renderCard(card, { up: true, static: true }));
    });
    container.appendChild(row);
    container.appendChild(el("p", "hand-name", name || "No hand"));
  }

  var celebrateFrame = 0;

  function stopCelebration() {
    if (celebrateFrame) cancelAnimationFrame(celebrateFrame);
    celebrateFrame = 0;
    var canvas = document.getElementById("confetti");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
  }

  function celebrate() {
    stopCelebration();
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var canvas = document.getElementById("confetti");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    canvas.hidden = false;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    var colors = ["#f0d48a", "#fff8df", "#d23b3b", "#8ee0a8", "#f6f1e4", "#7eb6ff"];
    var pieces = [];
    var i;
    for (i = 0; i < 140; i += 1) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.5,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 8,
        vy: 2.2 + Math.random() * 3.4,
        vx: -1.6 + Math.random() * 3.2,
        rot: Math.random() * 6,
        vr: -0.18 + Math.random() * 0.36,
        color: colors[i % colors.length]
      });
    }
    var started = performance.now();
    function draw(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (piece) {
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.rot += piece.vr;
        ctx.save();
        ctx.translate(piece.x, piece.y);
        ctx.rotate(piece.rot);
        ctx.fillStyle = piece.color;
        ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
        ctx.restore();
      });
      if (now - started < 3600) celebrateFrame = requestAnimationFrame(draw);
      else stopCelebration();
    }
    celebrateFrame = requestAnimationFrame(draw);
  }

  globalThis.MemoryPokerUI = {
    formatClock: formatClock,
    timeLabel: timeLabel,
    renderCard: renderCard,
    renderHand: renderHand,
    celebrate: celebrate,
    stopCelebration: stopCelebration
  };
})();
