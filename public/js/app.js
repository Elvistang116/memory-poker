(function () {
  "use strict";

  var UI = globalThis.MemoryPokerUI;
  var Poker = globalThis.MemoryPoker;

  var screens = ["home", "practice", "link", "game", "results", "left"];
  var game = {
    mode: null,
    phase: "idle",
    memorize: 0,
    answer: 0,
    grid: [],
    community: [],
    selected: [],
    locked: false,
    opponentLocked: false,
    opponentNote: "",
    offset: 0,
    clock: null,
    ws: null,
    role: null,
    code: null,
    seat: null,
    seats: 2,
    name: "",
    players: [],
    scoring: "race",
    starting: false,
    race: null,
    scores: null,
    gamesPlayed: 0,
    maxGames: 0,
    seriesOver: false,
    nextHandTimer: null,
    ceremonyTimer: null,
    againWaiting: false,
    againLabel: ""
  };

  var practiceMem = null;
  var practiceAns = null;
  var setupSeats = null;
  var setupMem = null;
  var setupAns = null;
  var setupRace = null;
  var creating = false;
  var outbox = [];

  var practiceMemorize = document.querySelector("#practice-memorize");
  var practiceAnswer = document.querySelector("#practice-answer");
  var practiceStart = document.querySelector("#practice-start");
  var setupSeatsGroup = document.querySelector("#setup-seats");
  var setupMemorize = document.querySelector("#setup-memorize");
  var setupAnswer = document.querySelector("#setup-answer");
  var setupRaceGroup = document.querySelector("#setup-race");
  var playerName = document.querySelector("#player-name");
  var partyCode = document.querySelector("#party-code");
  var partyLine = document.querySelector("#party-line");
  var partyMeta = document.querySelector("#party-meta");
  var partyStatus = document.querySelector("#party-status");
  var linkAlert = document.querySelector("#link-alert");
  var copyNote = document.querySelector("#copy-note");
  var phaseLabel = document.querySelector("#phase-label");
  var seriesLine = document.querySelector("#series-line");
  var hintEl = document.querySelector("#hint");
  var timerEl = document.querySelector("#timer");
  var lockBtn = document.querySelector("#lock-btn");
  var communityEl = document.querySelector("#community");
  var communityLabel = document.querySelector("#community-label");
  var gridEl = document.querySelector("#grid");
  var opponentNote = document.querySelector("#opponent-note");
  var keyHint = document.querySelector("#key-hint");
  var liveEl = document.querySelector("#live");
  var gameRoom = document.querySelector("#game-room");
  var gameExit = document.querySelector("#game-exit");
  var resultsTitle = document.querySelector("#results-title");
  var resultsNote = document.querySelector("#results-note");
  var standingsEl = document.querySelector("#standings");
  var awardsEl = document.querySelector("#awards");
  var allHands = document.querySelector("#all-hands");
  var yourHand = document.querySelector("#your-hand");
  var otherHand = document.querySelector("#other-hand");
  var resultsGrid = document.querySelector("#results-grid");
  var legendEl = document.querySelector("#legend");
  var playAgain = document.querySelector("#play-again");
  var resultsHome = document.querySelector("#results-home");
  var goAgain = document.querySelector("#go-again");
  var leaveParty = document.querySelector("#leave-party");
  var leftTitle = document.querySelector("#left-title");
  var leftCopy = document.querySelector("#left-copy");

  function announce(text) {
    liveEl.textContent = "";
    liveEl.textContent = text;
  }

  function showScreen(name) {
    screens.forEach(function (id) {
      document.getElementById("screen-" + id).hidden = id !== name;
    });
    var root = document.getElementById("screen-" + name);
    var headings = Array.prototype.filter.call(root.querySelectorAll("h1"), function (heading) {
      return !heading.closest("[hidden]");
    });
    if (headings[0]) headings[0].focus();
  }

  function stopClock() {
    if (game.clock) clearInterval(game.clock);
    game.clock = null;
  }

  function stopNextHandCountdown() {
    if (game.nextHandTimer) clearInterval(game.nextHandTimer);
    game.nextHandTimer = null;
    if (game.ceremonyTimer) clearTimeout(game.ceremonyTimer);
    game.ceremonyTimer = null;
  }

  function startNextHandCountdown(seconds) {
    stopNextHandCountdown();
    var base = resultsNote.textContent;
    var left = seconds;
    function paint() {
      resultsNote.textContent = (base ? base + " " : "") + "Next hand in " + left + "s.";
    }
    paint();
    game.nextHandTimer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        stopNextHandCountdown();
        resultsNote.textContent = (base ? base + " " : "") + "Next hand is starting.";
        return;
      }
      paint();
    }, 1000);
  }

  function startClock(endsAt, onDone) {
    stopClock();
    function tick() {
      var ms = endsAt - (Date.now() + game.offset);
      timerEl.textContent = UI.formatClock(ms);
      timerEl.classList.toggle("is-low", ms <= 10000 && ms > 0);
      if (ms <= 0) {
        stopClock();
        timerEl.textContent = "0:00";
        onDone();
      }
    }
    tick();
    game.clock = setInterval(tick, 200);
  }

  function orderedPick(pick) {
    return pick.slice().sort(function (a, b) { return a - b; });
  }

  function cardsFor(grid, community, pick) {
    if (!pick || pick.length !== 2) return [];
    return community.concat(orderedPick(pick).map(function (index) { return grid[index]; }));
  }

  function renderCommunityHidden() {
    communityEl.replaceChildren();
    var i;
    for (i = 0; i < 3; i += 1) {
      communityEl.appendChild(UI.renderCard(null, {
        up: false,
        static: true,
        label: "Community card, face down"
      }));
    }
  }

  function renderCommunityUp(cards) {
    communityEl.replaceChildren();
    cards.forEach(function (card) {
      var node = UI.renderCard(card, { up: false, static: true });
      communityEl.appendChild(node);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { node.classList.add("is-up"); });
      });
    });
  }

  function renderGrid(cards, faceUp) {
    gridEl.replaceChildren();
    gridEl.classList.remove("is-locked");
    cards.forEach(function (card, index) {
      var node = UI.renderCard(card, {
        up: faceUp,
        letter: Poker.letterFor(index)
      });
      node.addEventListener("click", function () { toggleCard(index); });
      gridEl.appendChild(node);
    });
  }

  function waitingCopy() {
    return game.seats > 2 ? "Waiting for the other players." : "Waiting for your opponent.";
  }

  function paintSelection() {
    Array.prototype.forEach.call(gridEl.children, function (node, index) {
      var on = game.selected.indexOf(index) !== -1;
      node.classList.toggle("is-selected", on);
      node.setAttribute("aria-pressed", on ? "true" : "false");
    });
    gridEl.classList.toggle("is-locked", game.locked);
    var answering = game.phase === "answer" && !game.locked;
    lockBtn.hidden = !answering;
    lockBtn.disabled = !(answering && game.selected.length === 2);
    keyHint.hidden = game.phase !== "answer";
    if (answering) {
      if (game.selected.length === 0) hintEl.textContent = "Pick the two cards that make your best poker hand.";
      else if (game.selected.length === 1) hintEl.textContent = "1 card selected. Choose one more.";
      else hintEl.textContent = "2 cards selected. Lock them in, or change a card.";
    }
    opponentNote.textContent = game.opponentNote || "";
  }

  function toggleCard(index) {
    if (game.phase !== "answer" || game.locked) return;
    var at = game.selected.indexOf(index);
    if (at >= 0) game.selected.splice(at, 1);
    else if (game.selected.length < 2) game.selected.push(index);
    else return;
    paintSelection();
    if (game.mode === "link") send({ type: "select", indices: game.selected.slice() });
  }

  function lockIn() {
    if (game.phase !== "answer" || game.locked || game.selected.length !== 2) return;
    game.locked = true;
    paintSelection();
    announce("Locked in.");
    if (game.mode === "practice") {
      hintEl.textContent = "Locked in.";
      showPracticeResults(false);
      return;
    }
    hintEl.textContent = "Locked in. " + waitingCopy();
    send({ type: "lock", indices: game.selected.slice() });
  }

  function openTable(memorizeSeconds) {
    stopNextHandCountdown();
    showScreen("game");
    document.title = "Memorize · Memory Poker";
    phaseLabel.textContent = "Memorize";
    hintEl.textContent = "Study the grid. Positions are A through P.";
    game.opponentNote = "";
    opponentNote.textContent = "";
    communityLabel.textContent = "Community cards stay hidden until the answer.";
    gameExit.textContent = game.mode === "link" ? "← Leave" : "← Home";
    gameRoom.hidden = game.mode !== "link";
    gameRoom.textContent = game.code || "";
    lockBtn.hidden = true;
    keyHint.hidden = true;
    timerEl.classList.remove("is-low");
    timerEl.textContent = UI.formatClock(memorizeSeconds * 1000);
    renderGrid(game.grid, true);
    renderCommunityHidden();
    paintSeriesLine();
    announce("Memorization started.");
  }

  function raceLabel(race) {
    if (race === 2) return "Race to 2 of 3";
    if (race === 3) return "Race to 3 of 5";
    if (race === 4) return "Race to 4 of 7";
    return "";
  }

  function matchLabel(seats, race) {
    if (seats >= 3) return (race * 2 - 1) + " rounds";
    return raceLabel(race);
  }

  function paintSeriesLine() {
    if (game.mode !== "link" || !game.race) {
      seriesLine.hidden = true;
      seriesLine.textContent = "";
      return;
    }
    if (game.scoring === "points" && game.players && game.players.length) {
      seriesLine.hidden = false;
      seriesLine.textContent = game.players.map(function (player) {
        var label = player.seat === game.seat ? "You" : player.name;
        return label + " " + player.points;
      }).join(" · ") + " · Game " + (game.gamesPlayed + 1) + " of " + game.maxGames;
      return;
    }
    if (!game.scores || !game.role) {
      seriesLine.hidden = true;
      seriesLine.textContent = "";
      return;
    }
    var yours = game.role === "host" ? game.scores.host : game.scores.guest;
    var theirs = game.role === "host" ? game.scores.guest : game.scores.host;
    seriesLine.hidden = false;
    seriesLine.textContent = "You " + yours + " – " + theirs + " · " + raceLabel(game.race) + " · Game " + (game.gamesPlayed + 1);
  }

  function beginAnswer(endsAt, onDone) {
    game.phase = "answer";
    game.selected = [];
    game.locked = false;
    game.opponentLocked = false;
    game.opponentNote = "";
    document.title = "Answer · Memory Poker";
    phaseLabel.textContent = "Answer";
    communityLabel.textContent = "Community cards";
    hintEl.textContent = "Pick the two cards that make your best poker hand.";
    Array.prototype.forEach.call(gridEl.children, function (node) {
      node.classList.remove("is-up", "is-selected");
      node.setAttribute("aria-pressed", "false");
      node.setAttribute("aria-label", "Card " + node.dataset.letter + ", face down");
    });
    renderCommunityUp(game.community);
    paintSelection();
    announce("Answering started. Community cards are face up.");
    phaseLabel.focus();
    startClock(endsAt, onDone);
  }

  function startPracticeRound() {
    var dealt = Poker.dealRound();
    game.mode = "practice";
    game.phase = "memorize";
    game.role = null;
    game.code = null;
    game.scoring = "race";
    game.grid = dealt.grid;
    game.community = dealt.community;
    game.selected = [];
    game.locked = false;
    game.opponentLocked = false;
    game.offset = 0;
    UI.stopCelebration();
    openTable(game.memorize);
    startClock(Date.now() + game.memorize * 1000, function () {
      if (game.mode !== "practice" || game.phase !== "memorize") return;
      beginAnswer(Date.now() + game.answer * 1000, function () {
        if (game.mode !== "practice" || game.phase !== "answer") return;
        if (game.selected.length === 2) game.locked = true;
        showPracticeResults(game.selected.length !== 2);
      });
    });
  }

  function showPracticeResults(incomplete) {
    if (game.phase === "results") return;
    game.phase = "results";
    stopClock();
    var pick = game.selected.length === 2 ? game.selected.slice() : null;
    var yours = pick ? Poker.evaluateFive(cardsFor(game.grid, game.community, pick)) : null;
    var best = Poker.bestHand(game.grid, game.community);
    var found = !!(yours && Poker.compareHands(yours, best.hand) === 0);
    showResults({
      title: "Round complete",
      tone: "neutral",
      note: incomplete
        ? "Time ran out before two cards were chosen."
        : (found ? "That is the best hand on the board." : ""),
      yourTitle: "Your hand",
      yourName: yours ? yours.name : "No hand",
      yourCards: cardsFor(game.grid, game.community, pick),
      yourPick: pick,
      otherTitle: found ? "" : "Best possible",
      otherName: found ? "" : best.hand.name,
      otherCards: found ? [] : cardsFor(game.grid, game.community, best.picks),
      showOther: !found,
      bestPicks: found ? null : best.picks,
      theirPicks: null,
      grid: game.grid,
      celebrate: false,
      practice: true
    });
  }

  function paintStandings(rows) {
    standingsEl.replaceChildren();
    if (!rows || !rows.length) {
      standingsEl.hidden = true;
      return;
    }
    standingsEl.hidden = false;
    rows.forEach(function (row) {
      var li = document.createElement("li");
      if (row.seat === game.seat) li.className = "you";
      var place = document.createElement("span");
      place.textContent = row.rank + ". " + row.name;
      var pts = document.createElement("span");
      pts.textContent = row.points + " pts";
      li.append(place, pts);
      standingsEl.appendChild(li);
    });
  }

  function paintAwards(awards) {
    awardsEl.replaceChildren();
    if (!awards) {
      awardsEl.hidden = true;
      return;
    }
    awardsEl.hidden = false;
    function add(text) {
      var line = document.createElement("p");
      line.textContent = text;
      awardsEl.appendChild(line);
    }
    add("Worst combination — " + awards.worst.names.join(" and ") + " (" + awards.worst.hand + ")");
    if (awards.flash && awards.flash.names.length) {
      add("The flash — " + awards.flash.names.join(" and ") + " took the least time to answer.");
    }
    if (awards.turtle && awards.turtle.names.length) {
      add("The turtle — " + awards.turtle.names.join(" and ") + " took the most time to answer.");
    }
  }

  function paintAllHands(players, grid, community) {
    allHands.replaceChildren();
    if (!players || !players.length) {
      allHands.hidden = true;
      return;
    }
    allHands.hidden = false;
    players.forEach(function (player) {
      var block = document.createElement("div");
      block.className = "hand-block";
      allHands.appendChild(block);
      var who = player.name + (player.seat === game.seat ? " (you)" : "");
      UI.renderHand(
        block,
        who + " · +" + player.roundPoints,
        cardsFor(grid, community, player.pick),
        player.hand ? player.hand.name : "No hand"
      );
    });
  }

  function runCeremony(view) {
    var steps = view.ceremony.slice();
    var index = 0;
    function showStep() {
      if (game.phase !== "results") return;
      if (index < steps.length) {
        var step = steps[index];
        var winStep = step.label === "Winner" || step.label === "Winners";
        resultsTitle.textContent = step.label;
        resultsTitle.className = "outcome outcome-place" + (winStep ? " outcome-win" : "");
        resultsNote.textContent = step.names.join(" and ") + " · " + step.points + " points";
        announce(step.label + ". " + resultsNote.textContent);
        if (winStep && view.matchWin) UI.celebrate();
        index += 1;
        game.ceremonyTimer = setTimeout(showStep, 4000);
        return;
      }
      resultsTitle.textContent = "Prizes";
      resultsTitle.className = "outcome outcome-place";
      resultsNote.textContent = "";
      paintAwards(view.awards);
      goAgain.hidden = false;
      leaveParty.hidden = false;
      goAgain.disabled = !!game.againWaiting;
      goAgain.textContent = game.againWaiting ? game.againLabel : "New match";
      announce("Prizes.");
    }
    showStep();
  }

  function showResults(view) {
    game.againWaiting = false;
    game.againLabel = "";
    document.title = view.title + " · Memory Poker";
    resultsTitle.textContent = view.title;
    resultsTitle.className = "outcome outcome-" + view.tone;
    resultsNote.textContent = view.note || "";
    paintStandings(view.standings);
    awardsEl.hidden = true;
    awardsEl.replaceChildren();
    if (view.players) {
      yourHand.hidden = true;
      otherHand.hidden = true;
      yourHand.replaceChildren();
      otherHand.replaceChildren();
      paintAllHands(view.players, view.grid, view.community);
    } else {
      allHands.hidden = true;
      allHands.replaceChildren();
      yourHand.hidden = false;
      UI.renderHand(yourHand, view.yourTitle, view.yourCards, view.yourName);
      if (view.showOther) UI.renderHand(otherHand, view.otherTitle, view.otherCards, view.otherName);
      else {
        otherHand.replaceChildren();
        otherHand.hidden = true;
      }
    }
    resultsGrid.replaceChildren();
    view.grid.forEach(function (card, index) {
      var node = UI.renderCard(card, { up: true, static: true, letter: Poker.letterFor(index) });
      resultsGrid.appendChild(node);
    });
    if (view.players) {
      var palette = ["is-p1", "is-p2", "is-p3"];
      var used = 0;
      view.players.forEach(function (player) {
        var mark = player.seat === game.seat ? "is-yours" : palette[used++] || "is-p3";
        (player.pick || []).forEach(function (index) {
          resultsGrid.children[index].classList.add(mark);
        });
      });
    } else {
      view.grid.forEach(function (card, index) {
        var node = resultsGrid.children[index];
        if (view.yourPick && view.yourPick.indexOf(index) !== -1) node.classList.add("is-yours");
        if (view.theirPicks && view.theirPicks.indexOf(index) !== -1) node.classList.add("is-theirs");
        if (view.bestPicks && view.bestPicks.indexOf(index) !== -1 && !(view.yourPick && view.yourPick.indexOf(index) !== -1)) {
          node.classList.add("is-best");
        }
      });
    }
    if (view.practice) {
      legendEl.textContent = view.bestPicks
        ? "Gold is your pick. Green is a better pair still on the grid."
        : "Gold is your pick.";
    } else if (view.players) {
      legendEl.textContent = "Gold is your pick. Blue, purple, and orange are the other players.";
    } else {
      legendEl.textContent = "Gold is your pick. Blue is your opponent.";
    }
    var ceremony = view.ceremony && view.ceremony.length;
    playAgain.hidden = !view.practice;
    resultsHome.hidden = !view.practice;
    goAgain.hidden = view.practice || !!view.autoNext || !!ceremony;
    leaveParty.hidden = view.practice || !!view.autoNext || !!ceremony;
    goAgain.disabled = false;
    goAgain.textContent = view.goAgainLabel || "Go Again";
    showScreen("results");
    if (ceremony) runCeremony(view);
    else if (view.celebrate) UI.celebrate();
    else UI.stopCelebration();
    if (view.autoNext) startNextHandCountdown(view.autoNext);
    if (!ceremony) announce(view.autoNext ? view.title + ". Next hand in " + view.autoNext + " seconds." : view.title);
  }

  function goHome() {
    stopClock();
    stopNextHandCountdown();
    UI.stopCelebration();
    if (game.mode === "link" && game.role) send({ type: "leave" });
    game.mode = null;
    game.phase = "idle";
    game.role = null;
    game.code = null;
    game.seat = null;
    game.players = [];
    game.starting = false;
    game.againWaiting = false;
    setupSeats = null;
    setupMem = null;
    setupAns = null;
    setupRace = null;
    creating = false;
    playerName.value = "";
    clearPressed(setupSeatsGroup);
    clearPressed(setupMemorize);
    clearPressed(setupAnswer);
    clearPressed(setupRaceGroup);
    paintRaceLabels();
    document.title = "Memory Poker";
    showScreen("home");
  }

  function showLeft(title, copy) {
    stopClock();
    stopNextHandCountdown();
    UI.stopCelebration();
    game.phase = "idle";
    game.role = null;
    game.code = null;
    leftTitle.textContent = title;
    leftCopy.textContent = copy;
    document.title = title + " · Memory Poker";
    showScreen("left");
  }

  function clearPressed(container) {
    Array.prototype.forEach.call(container.querySelectorAll("button"), function (button) {
      button.setAttribute("aria-pressed", "false");
    });
  }

  function showLinkPart(part) {
    document.querySelector("#link-chooser").hidden = part !== "chooser";
    document.querySelector("#link-setup").hidden = part !== "setup";
    document.querySelector("#link-party").hidden = part !== "party";
    showScreen("link");
  }

  function paintRaceLabels() {
    var multi = setupSeats >= 3;
    var labels = multi
      ? { 2: "3 rounds", 3: "5 rounds", 4: "7 rounds" }
      : { 2: "Race to 2 of 3", 3: "Race to 3 of 5", 4: "Race to 4 of 7" };
    Array.prototype.forEach.call(setupRaceGroup.querySelectorAll("button"), function (button) {
      button.textContent = labels[button.dataset.race] || button.textContent;
    });
  }

  function cleanTypedName(value) {
    return String(value || "").replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  }

  function enteredName() {
    return cleanTypedName(playerName.value).slice(0, 16).trim();
  }

  function paintParty(message) {
    var players = (message.players || []).slice().sort(function (a, b) { return a.seat - b.seat; });
    partyCode.textContent = message.code || "";
    partyLine.replaceChildren();
    players.forEach(function (player) {
      var name = document.createElement("span");
      name.textContent = player.name;
      if (player.seat === 0) name.className = "is-host";
      partyLine.appendChild(name);
    });
    var seats = message.seats || players.length;
    partyMeta.textContent = UI.timeLabel(message.memorize) + " to memorize · " + UI.timeLabel(message.answer) + " to answer · " + matchLabel(seats, message.race);
    var need = seats - players.length;
    if (message.starting) partyStatus.textContent = "Get ready. The hand is starting.";
    else if (need > 0) partyStatus.textContent = "Waiting for " + need + (need === 1 ? " more player." : " more players.");
    else partyStatus.textContent = "Everyone is here.";
  }

  function onGitHubPages() {
    return /(^|\.)github\.io$/i.test(location.hostname);
  }

  function linkOffline() {
    return location.protocol === "file:" || onGitHubPages();
  }

  function linkOfflineMessage() {
    if (onGitHubPages()) {
      return "Link Play needs the live game server, so it is not available on this public page. Practice Mode works here.";
    }
    return "Link Play needs the game server. Run npm start and open the local address.";
  }

  function send(message) {
    if (linkOffline()) return;
    var payload = JSON.stringify(message);
    if (game.ws && game.ws.readyState === 1) game.ws.send(payload);
    else {
      outbox.push(payload);
      connect();
    }
  }

  function flush() {
    while (outbox.length && game.ws && game.ws.readyState === 1) {
      game.ws.send(outbox.shift());
    }
  }

  function connect() {
    if (linkOffline()) {
      linkAlert.textContent = linkOfflineMessage();
      return;
    }
    if (game.ws && (game.ws.readyState === 0 || game.ws.readyState === 1)) return;
    var url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
    var socket = new WebSocket(url);
    game.ws = socket;
    socket.addEventListener("open", function () {
      linkAlert.textContent = "";
      flush();
    });
    socket.addEventListener("message", function (event) {
      var message;
      try { message = JSON.parse(event.data); } catch (err) { return; }
      onNet(message);
    });
    socket.addEventListener("close", function () {
      if (game.ws === socket) game.ws = null;
      var playing = game.mode === "link" && (game.role || game.phase === "memorize" || game.phase === "answer" || game.phase === "results");
      if (!game.role) creating = false;
      if (playing) showLeft("Connection lost", "The link to the table closed.");
    });
    socket.addEventListener("error", function () {});
  }

  function onNet(message) {
    if (message.type === "created" || message.type === "joined") {
      creating = false;
      game.mode = "link";
      game.role = message.role;
      game.code = message.code;
      game.seat = message.seat;
      game.seats = message.seats;
      game.name = message.name;
      game.players = message.players || [];
      game.race = message.race;
      game.starting = false;
      copyNote.hidden = true;
      linkAlert.textContent = "";
      paintParty(message);
      showLinkPart("party");
      return;
    }
    if (message.type === "lobby") {
      game.code = message.code;
      game.seat = message.seat;
      game.seats = message.seats;
      game.players = message.players || [];
      game.race = message.race;
      game.starting = !!message.starting;
      if (game.phase === "memorize" || game.phase === "answer" || game.phase === "results") return;
      paintParty(message);
      if (document.querySelector("#link-party").hidden) showLinkPart("party");
      return;
    }
    if (message.type === "starting") {
      game.starting = true;
      partyStatus.textContent = "Get ready. The hand is starting.";
      return;
    }
    if (message.type === "memorize") {
      game.mode = "link";
      game.phase = "memorize";
      game.offset = message.serverNow - Date.now();
      game.grid = message.grid;
      game.community = [];
      game.selected = [];
      game.locked = false;
      game.opponentLocked = false;
      game.memorize = message.memorizeSeconds;
      game.answer = message.answerSeconds;
      game.race = message.race;
      game.seats = message.seats || game.seats;
      game.seat = message.seat != null ? message.seat : game.seat;
      game.scoring = message.scoring || (game.seats > 2 ? "points" : "race");
      game.scores = message.scores;
      game.players = message.players || game.players;
      game.gamesPlayed = message.gamesPlayed || 0;
      game.maxGames = message.maxGames || 0;
      game.seriesOver = false;
      game.againWaiting = false;
      UI.stopCelebration();
      openTable(message.memorizeSeconds);
      startClock(message.endsAt, function () {
        if (game.phase !== "memorize") return;
        hintEl.textContent = "Time is up.";
      });
      return;
    }
    if (message.type === "answer") {
      if (game.phase === "answer" || game.phase === "results") return;
      game.offset = message.serverNow - Date.now();
      game.community = message.community;
      game.answer = message.answerSeconds;
      beginAnswer(message.endsAt, function () {
        if (game.phase !== "answer") return;
        hintEl.textContent = "Time is up.";
      });
      return;
    }
    if (message.type === "locked") {
      game.locked = true;
      paintSelection();
      hintEl.textContent = "Locked in. " + waitingCopy();
      return;
    }
    if (message.type === "opponent-locked") {
      game.opponentLocked = true;
      game.opponentNote = message.name ? message.name + " locked in." : "Opponent locked in.";
      opponentNote.textContent = game.opponentNote;
      announce(game.opponentNote);
      return;
    }
    if (message.type === "results") {
      game.phase = "results";
      stopClock();
      game.seriesOver = !!message.seriesOver;
      game.race = message.race;
      game.gamesPlayed = message.gamesPlayed || 0;
      game.seat = message.seat != null ? message.seat : game.seat;
      if (message.scoring === "points") {
        var you = (message.players || []).filter(function (player) { return player.seat === game.seat; })[0];
        showResults({
          title: "Round " + message.gamesPlayed,
          tone: "neutral",
          note: "You scored " + message.roundPoints + (message.roundPoints === 1 ? " point." : " points."),
          players: message.players,
          standings: message.standings,
          community: message.community,
          grid: message.grid,
          ceremony: message.seriesOver ? message.ceremony : null,
          awards: message.seriesOver ? message.awards : null,
          matchWin: message.matchOutcome === "win",
          celebrate: false,
          practice: false,
          autoNext: !message.seriesOver && message.nextInMs > 0 ? Math.round(message.nextInMs / 1000) : 0,
          goAgainLabel: "New match"
        });
        if (you && game.players) {
          game.players = message.standings ? message.standings.map(function (row) {
            return { name: row.name, seat: row.seat, points: row.points };
          }) : game.players;
        }
        return;
      }
      var handTitles = { win: "YOU WIN!", lose: "YOU LOSE", tie: "TIE" };
      var matchTitles = { win: "YOU WIN THE MATCH", lose: "YOU LOSE THE MATCH", tie: "MATCH TIE" };
      var noteParts = [];
      if (message.seriesOver) {
        if (message.outcome === "win") noteParts.push("You won the hand.");
        else if (message.outcome === "lose") noteParts.push("You lost the hand.");
        else noteParts.push("The hand was a tie.");
      }
      if (!message.yourHand) noteParts.push("Time ran out before two cards were chosen.");
      if (message.race) {
        noteParts.push("Series " + message.yourScore + "–" + message.opponentScore + ". " + raceLabel(message.race) + ". Game " + message.gamesPlayed + " of " + message.maxGames + ".");
      }
      showResults({
        title: message.seriesOver ? (matchTitles[message.matchOutcome] || "MATCH TIE") : (handTitles[message.outcome] || "TIE"),
        tone: message.seriesOver ? (message.matchOutcome || "tie") : (message.outcome || "tie"),
        note: noteParts.join(" "),
        yourTitle: "Your hand",
        yourName: message.yourHand ? message.yourHand.name : "No hand",
        yourCards: cardsFor(message.grid, message.community, message.yourPick),
        yourPick: message.yourPick,
        otherTitle: "Opponent",
        otherName: message.opponentHand ? message.opponentHand.name : "No hand",
        otherCards: cardsFor(message.grid, message.community, message.opponentPick),
        showOther: true,
        bestPicks: null,
        theirPicks: message.opponentPick,
        grid: message.grid,
        celebrate: message.seriesOver ? message.matchOutcome === "win" : message.outcome === "win",
        practice: false,
        autoNext: message.nextInMs > 0 ? Math.round(message.nextInMs / 1000) : 0,
        goAgainLabel: message.seriesOver ? "New match" : "Go Again"
      });
      return;
    }
    if (message.type === "again-status") {
      if (message.youReady && message.readyCount < message.total) {
        game.againWaiting = true;
        game.againLabel = message.total === 2
          ? (game.seriesOver ? "Waiting for a new match" : "Waiting for opponent")
          : "Waiting (" + message.readyCount + " of " + message.total + ")";
        if (!goAgain.hidden) {
          goAgain.disabled = true;
          goAgain.textContent = game.againLabel;
        }
      } else if (!message.youReady && message.readyCount > 0 && !game.ceremonyTimer) {
        resultsNote.textContent = message.total === 2
          ? (game.seriesOver ? "Your opponent is ready for a new match." : "Your opponent is ready for another round.")
          : message.readyCount + " of " + message.total + " are ready for a new match.";
      }
      return;
    }
    if (message.type === "opponent-left") {
      game.mode = "link";
      showLeft(message.name ? message.name + " left" : "Opponent left", "The table is closed.");
      game.mode = null;
      return;
    }
    if (message.type === "error") {
      creating = false;
      linkAlert.textContent = message.message;
      announce(message.message);
    }
  }

  function bindTimes(container, onPick) {
    container.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-seconds]");
      if (!button || !container.contains(button) || button.disabled) return;
      Array.prototype.forEach.call(container.querySelectorAll("button"), function (item) {
        item.setAttribute("aria-pressed", "false");
      });
      button.setAttribute("aria-pressed", "true");
      onPick(Number(button.dataset.seconds));
    });
  }

  function bindChoice(container, attr, onPick) {
    container.addEventListener("click", function (event) {
      var button = event.target.closest("button[" + attr + "]");
      if (!button || !container.contains(button) || button.disabled) return;
      Array.prototype.forEach.call(container.querySelectorAll("button"), function (item) {
        item.setAttribute("aria-pressed", "false");
      });
      button.setAttribute("aria-pressed", "true");
      onPick(Number(button.getAttribute(attr)));
    });
  }

  document.querySelector("#go-practice").addEventListener("click", function () {
    game.mode = null;
    document.title = "Practice Mode · Memory Poker";
    showScreen("practice");
  });

  document.querySelector("#practice-back").addEventListener("click", goHome);
  document.querySelector("#go-link").addEventListener("click", function () {
    game.mode = "link";
    game.phase = "idle";
    linkAlert.textContent = "";
    document.title = "Link Play · Memory Poker";
    showLinkPart("chooser");
    playerName.focus();
    connect();
  });
  document.querySelector("#link-back").addEventListener("click", goHome);

  bindTimes(practiceMemorize, function (seconds) {
    practiceMem = seconds;
    practiceStart.hidden = !(practiceMem && practiceAns);
  });
  bindTimes(practiceAnswer, function (seconds) {
    practiceAns = seconds;
    practiceStart.hidden = !(practiceMem && practiceAns);
  });

  practiceStart.addEventListener("click", function () {
    if (!practiceMem || !practiceAns) return;
    game.memorize = practiceMem;
    game.answer = practiceAns;
    startPracticeRound();
  });

  document.querySelector("#create-room").addEventListener("click", function () {
    linkAlert.textContent = "";
    if (linkOffline()) {
      linkAlert.textContent = linkOfflineMessage();
      return;
    }
    if (!enteredName()) {
      linkAlert.textContent = "Enter your name.";
      playerName.focus();
      return;
    }
    game.mode = "link";
    showLinkPart("setup");
  });

  document.querySelector("#join-code").addEventListener("input", function (event) {
    event.target.value = event.target.value.toLowerCase().replace(/[^a-z]/g, "").slice(0, 4);
    linkAlert.textContent = "";
  });

  document.querySelector("#join-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var code = document.querySelector("#join-code").value.trim().toLowerCase();
    var name = enteredName();
    if (!name) {
      linkAlert.textContent = "Enter your name.";
      playerName.focus();
      return;
    }
    if (!/^[a-z]{4}$/.test(code)) {
      linkAlert.textContent = "Enter a 4-letter room code.";
      return;
    }
    if (linkOffline()) {
      linkAlert.textContent = linkOfflineMessage();
      return;
    }
    game.mode = "link";
    linkAlert.textContent = "";
    send({ type: "join", code: code, name: name });
  });

  document.querySelector("#copy-code").addEventListener("click", function () {
    var text = partyCode.textContent;
    function mark(copy) {
      copyNote.textContent = copy;
      copyNote.hidden = false;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { mark("Code copied."); }).catch(function () {
        mark("Select the code and copy it.");
      });
      return;
    }
    mark("Select the code and copy it.");
  });

  bindChoice(setupSeatsGroup, "data-seats", function (seats) {
    setupSeats = seats;
    paintRaceLabels();
  });
  bindTimes(setupMemorize, function (seconds) { setupMem = seconds; });
  bindTimes(setupAnswer, function (seconds) { setupAns = seconds; });
  bindChoice(setupRaceGroup, "data-race", function (race) { setupRace = race; });

  document.querySelector("#start-room-form").addEventListener("submit", function (event) {
    event.preventDefault();
    if (creating) return;
    var name = enteredName();
    if (!setupSeats || !setupMem || !setupAns || !setupRace) {
      linkAlert.textContent = "Choose how many players, a memorization time, an answering time, and a match length.";
      return;
    }
    if (!name) {
      linkAlert.textContent = "Enter your name.";
      showLinkPart("chooser");
      playerName.focus();
      return;
    }
    if (linkOffline()) {
      linkAlert.textContent = linkOfflineMessage();
      return;
    }
    creating = true;
    linkAlert.textContent = "";
    game.mode = "link";
    send({
      type: "create",
      name: name,
      seats: setupSeats,
      memorize: setupMem,
      answer: setupAns,
      race: setupRace
    });
  });

  lockBtn.addEventListener("click", lockIn);
  gameExit.addEventListener("click", goHome);
  playAgain.addEventListener("click", startPracticeRound);
  resultsHome.addEventListener("click", goHome);
  goAgain.addEventListener("click", function () {
    send({ type: "again" });
  });
  leaveParty.addEventListener("click", goHome);
  document.querySelector("#left-home").addEventListener("click", goHome);

  document.addEventListener("keydown", function (event) {
    var tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (event.key === "Enter" && game.phase === "answer" && !lockBtn.hidden && !lockBtn.disabled) {
      event.preventDefault();
      lockIn();
      return;
    }
    if (game.phase !== "answer" || game.locked) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var key = event.key.toUpperCase();
    if (key.length === 1 && key >= "A" && key <= "P") {
      event.preventDefault();
      toggleCard(key.charCodeAt(0) - 65);
    }
  });
})();
