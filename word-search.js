(function () {
  var WORD_COUNT = 8;
  var EASY_DIRECTIONS = [
    [0, 1],  // Left-to-Right
    [1, 0],  // Top-to-Bottom
    [1, 1],  // Diagonal Down-Right
    [-1, 1]  // Diagonal Up-Right
  ];
  var ALL_DIRECTIONS = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ];

  var SVG_NS = "http://www.w3.org/2000/svg";
  var WORD_COLORS = 8;
  var SNAP_DIRS = [
    { dr: 0, dc: 1 },   // 0 deg (right)
    { dr: 1, dc: 1 },   // 45 deg (down-right)
    { dr: 1, dc: 0 },   // 90 deg (down)
    { dr: 1, dc: -1 },  // 135 deg (down-left)
    { dr: 0, dc: -1 },  // 180 deg (left)
    { dr: -1, dc: -1 }, // -135 deg (up-left)
    { dr: -1, dc: 0 },  // -90 deg (up)
    { dr: -1, dc: 1 }   // -45 deg (up-right)
  ];

  var categorySelect = document.getElementById("category");
  var gridSizeSelect = document.getElementById("grid-size");
  var paperSizeSelect = document.getElementById("paper-size");
  var form = document.getElementById("puzzle-form");
  var customPanel = document.getElementById("custom-panel");
  var customRows = document.getElementById("custom-rows");
  var customTitle = document.getElementById("custom-title");
  var message = document.getElementById("form-message");
  var sheet = document.getElementById("sheet");
  var title = document.getElementById("puzzle-title");
  var sheetNote = document.getElementById("sheet-note");
  var dragTip = document.getElementById("drag-tip");
  var gridWrap = document.getElementById("grid-wrap");
  var gridOverlay = document.getElementById("grid-overlay");
  var gridEl = document.getElementById("grid");
  var wordList = document.getElementById("word-list");
  var clueList = document.getElementById("clue-list");
  var celebration = document.getElementById("celebration");
  var answerToggle = document.getElementById("answer-toggle");
  var printButton = document.getElementById("print-button");

  var puzzle = null;
  var showAnswers = false;
  var drag = null;
  var cellEls = [];
  var selectedEls = [];
  var answerLayerEl = null;
  var foundLayerEl = null;
  var dragLineEl = null;
  var dragDotEl = null;
  var pendingMove = null;
  var rafId = 0;

  function shuffle(list) {
    var copy = list.slice();
    for (var index = copy.length - 1; index > 0; index -= 1) {
      var swap = Math.floor(Math.random() * (index + 1));
      var hold = copy[index];
      copy[index] = copy[swap];
      copy[swap] = hold;
    }
    return copy;
  }

  function setMessage(text) {
    message.textContent = text || "";
  }

  function fillCategories() {
    var data = window.PUZZLE_DATA;
    if (!data || !Array.isArray(data.categories)) {
      setMessage("Word lists could not be loaded.");
      return;
    }
    data.categories.forEach(function (category) {
      var option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name;
      categorySelect.appendChild(option);
    });
    var custom = document.createElement("option");
    custom.value = "custom";
    custom.textContent = "+ Create Custom List";
    categorySelect.appendChild(custom);
  }

  function buildCustomRows() {
    for (var index = 1; index <= WORD_COUNT; index += 1) {
      var row = document.createElement("div");
      row.className = "custom-row";
      var wordLabel = document.createElement("label");
      wordLabel.className = "field";
      wordLabel.textContent = "Word " + index;
      var wordInput = document.createElement("input");
      wordInput.className = "custom-word";
      wordInput.type = "text";
      wordInput.maxLength = 8;
      wordInput.autocomplete = "off";
      wordInput.setAttribute("aria-label", "Word " + index);
      wordLabel.appendChild(wordInput);

      var clueLabel = document.createElement("label");
      clueLabel.className = "field";
      clueLabel.textContent = "Clue " + index;
      var clueInput = document.createElement("input");
      clueInput.className = "custom-clue";
      clueInput.type = "text";
      clueInput.maxLength = 90;
      clueInput.setAttribute("aria-label", "Clue " + index);
      clueLabel.appendChild(clueInput);

      row.appendChild(wordLabel);
      row.appendChild(clueLabel);
      customRows.appendChild(row);
    }
  }

  function readCustomList() {
    var topic = customTitle.value.trim();
    if (!topic) {
      return { error: "Enter a topic title for your custom list." };
    }
    var words = [];
    var seen = {};
    var rows = customRows.querySelectorAll(".custom-row");
    for (var index = 0; index < rows.length; index += 1) {
      var word = rows[index].querySelector(".custom-word").value.trim().toUpperCase();
      var clue = rows[index].querySelector(".custom-clue").value.trim();
      if (!/^[A-Z]{3,8}$/.test(word)) {
        return { error: "Word " + (index + 1) + " must be 3 to 8 letters, with no spaces." };
      }
      if (!clue) {
        return { error: "Enter a clue for " + word + "." };
      }
      if (seen[word]) {
        return { error: "Use eight different words. " + word + " is repeated." };
      }
      seen[word] = true;
      words.push({ word: word, clue: clue });
    }
    return { topic: topic, words: words };
  }

  function canPlace(grid, word, row, col, dir) {
    var size = grid.length;
    for (var index = 0; index < word.length; index += 1) {
      var nextRow = row + dir[0] * index;
      var nextCol = col + dir[1] * index;
      if (nextRow < 0 || nextCol < 0 || nextRow >= size || nextCol >= size) {
        return false;
      }
      var existing = grid[nextRow][nextCol];
      if (existing && existing !== word[index]) {
        return false;
      }
    }
    return true;
  }

  function directionsForSize(size) {
    return size <= 10 ? EASY_DIRECTIONS : ALL_DIRECTIONS;
  }

  function placeWords(entries, size) {
    var allowedDirections = directionsForSize(size);
    var grid = [];
    for (var row = 0; row < size; row += 1) {
      grid.push(new Array(size).fill(""));
    }
    var placements = [];
    var ordered = entries.slice().sort(function (a, b) {
      return b.word.length - a.word.length;
    });

    for (var wordIndex = 0; wordIndex < ordered.length; wordIndex += 1) {
      var word = ordered[wordIndex].word;
      var placed = false;
      var directions = shuffle(allowedDirections);
      for (var attempt = 0; attempt < 240 && !placed; attempt += 1) {
        var dir = directions[attempt % directions.length];
        var startRow = Math.floor(Math.random() * size);
        var startCol = Math.floor(Math.random() * size);
        if (canPlace(grid, word, startRow, startCol, dir)) {
          var cells = [];
          for (var letter = 0; letter < word.length; letter += 1) {
            var nextRow = startRow + dir[0] * letter;
            var nextCol = startCol + dir[1] * letter;
            grid[nextRow][nextCol] = word[letter];
            cells.push({ r: nextRow, c: nextCol });
          }
          placements.push({ word: word, cells: cells });
          placed = true;
        }
      }
      if (!placed) {
        return null;
      }
    }

    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (var fillRow = 0; fillRow < size; fillRow += 1) {
      for (var fillCol = 0; fillCol < size; fillCol += 1) {
        if (!grid[fillRow][fillCol]) {
          grid[fillRow][fillCol] = alphabet[Math.floor(Math.random() * alphabet.length)];
        }
      }
    }
    return { grid: grid, placements: placements };
  }

  function buildPuzzle(entries, size) {
    for (var attempt = 0; attempt < 40; attempt += 1) {
      var placed = placeWords(entries, size);
      if (placed) {
        return placed;
      }
    }
    return null;
  }

  function cellKey(row, col) {
    return row + "," + col;
  }

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (name) {
        el.setAttribute(name, String(attrs[name]));
      });
    }
    return el;
  }

  function resetOverlay(size) {
    if (!gridOverlay) {
      return;
    }
    gridOverlay.setAttribute("viewBox", "0 0 " + size + " " + size);
    gridOverlay.setAttribute("preserveAspectRatio", "none");
    gridOverlay.innerHTML = "";
    answerLayerEl = createSvgEl("g", { class: "answer-layer" });
    foundLayerEl = createSvgEl("g", { class: "found-layer" });
    dragLineEl = createSvgEl("line", {
      class: "drag-line",
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      visibility: "hidden"
    });
    dragDotEl = createSvgEl("circle", {
      class: "drag-dot",
      cx: 0,
      cy: 0,
      r: 0.39,
      visibility: "hidden"
    });
    gridOverlay.appendChild(answerLayerEl);
    gridOverlay.appendChild(foundLayerEl);
    gridOverlay.appendChild(dragLineEl);
    gridOverlay.appendChild(dragDotEl);
  }

  function addFoundLine(start, end, colorIndex) {
    if (!foundLayerEl) {
      return;
    }
    var line = createSvgEl("line", {
      class: "found-line word-c" + colorIndex,
      x1: start.c + 0.5,
      y1: start.r + 0.5,
      x2: end.c + 0.5,
      y2: end.r + 0.5
    });
    foundLayerEl.appendChild(line);
  }

  function syncAnswerOverlay() {
    if (!answerLayerEl || !foundLayerEl || !puzzle) {
      return;
    }
    answerLayerEl.innerHTML = "";
    foundLayerEl.style.display = showAnswers ? "none" : "";
    if (!showAnswers) {
      return;
    }
    puzzle.placements.forEach(function (placement) {
      if (!placement.cells.length) {
        return;
      }
      var start = placement.cells[0];
      var end = placement.cells[placement.cells.length - 1];
      var colorIndex = puzzle.wordColors[placement.word] || 0;
      answerLayerEl.appendChild(createSvgEl("line", {
        class: "answer-line word-c" + colorIndex,
        x1: start.c + 0.5,
        y1: start.r + 0.5,
        x2: end.c + 0.5,
        y2: end.r + 0.5
      }));
    });
  }

  function updateDragOverlay(selection) {
    if (!gridOverlay || !dragLineEl || !dragDotEl) {
      return;
    }
    if (!selection || !selection.length) {
      dragLineEl.setAttribute("visibility", "hidden");
      dragDotEl.setAttribute("visibility", "hidden");
      return;
    }
    var start = selection[0];
    var end = selection[selection.length - 1];
    if (selection.length === 1) {
      var sx = String(start.c + 0.5);
      var sy = String(start.r + 0.5);
      dragDotEl.setAttribute("cx", sx);
      dragDotEl.setAttribute("cy", sy);
      dragDotEl.setAttribute("visibility", "visible");
      dragLineEl.setAttribute("x1", sx);
      dragLineEl.setAttribute("y1", sy);
      dragLineEl.setAttribute("x2", sx);
      dragLineEl.setAttribute("y2", sy);
      dragLineEl.setAttribute("visibility", "hidden");
      return;
    }
    dragDotEl.setAttribute("visibility", "hidden");
    dragLineEl.setAttribute("x1", String(start.c + 0.5));
    dragLineEl.setAttribute("y1", String(start.r + 0.5));
    dragLineEl.setAttribute("x2", String(end.c + 0.5));
    dragLineEl.setAttribute("y2", String(end.r + 0.5));
    dragLineEl.setAttribute("visibility", "visible");
  }

  function applySelectionHighlight(selection) {
    for (var i = 0; i < selectedEls.length; i += 1) {
      selectedEls[i].classList.remove("is-selected");
    }
    selectedEls = [];
    if (puzzle && selection && selection.length) {
      var size = puzzle.grid.length;
      for (var j = 0; j < selection.length; j += 1) {
        var el = cellEls[selection[j].r * size + selection[j].c];
        if (el) {
          el.classList.add("is-selected");
          selectedEls.push(el);
        }
      }
    }
    updateDragOverlay(selection);
  }

  function buildLine(start, dr, dc, steps) {
    var cells = [];
    for (var index = 0; index <= steps; index += 1) {
      cells.push({ r: start.r + dr * index, c: start.c + dc * index });
    }
    return cells;
  }

  function snapSelectionFromPoint(clientX, clientY) {
    var size = puzzle.grid.length;
    var rect = drag.rect;
    var cellW = rect.width / size;
    var cellH = rect.height / size;
    var startX = rect.left + (drag.start.c + 0.5) * cellW;
    var startY = rect.top + (drag.start.r + 0.5) * cellH;
    var dx = clientX - startX;
    var dy = clientY - startY;
    var distance = Math.hypot(dx, dy);

    if (distance < Math.min(cellW, cellH) * 0.32) {
      drag.dirIndex = -1;
      return { cells: [drag.start], key: drag.start.r + "," + drag.start.c };
    }

    var angle = Math.atan2(dy, dx);
    var sector = Math.PI / 4;
    var rawIndex = ((Math.round(angle / sector) % 8) + 8) % 8;

    /* Small hysteresis deadband prevents flicker right at 22.5-degree borders. */
    if (drag.dirIndex >= 0 && rawIndex !== drag.dirIndex) {
      var lockedAngle = drag.dirIndex * sector;
      var diff = angle - lockedAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < sector * 0.58) {
        rawIndex = drag.dirIndex;
      }
    }
    drag.dirIndex = rawIndex;

    var dir = SNAP_DIRS[rawIndex];
    var pitch = Math.hypot(dir.dc * cellW, dir.dr * cellH);
    var ux = (dir.dc * cellW) / pitch;
    var uy = (dir.dr * cellH) / pitch;
    var projected = dx * ux + dy * uy;
    var steps = Math.max(0, Math.round(projected / pitch));

    var maxRowSteps = dir.dr > 0
      ? size - 1 - drag.start.r
      : dir.dr < 0
        ? drag.start.r
        : size;
    var maxColSteps = dir.dc > 0
      ? size - 1 - drag.start.c
      : dir.dc < 0
        ? drag.start.c
        : size;
    steps = Math.min(steps, maxRowSteps, maxColSteps);

    var cells = buildLine(drag.start, dir.dr, dir.dc, steps);
    var end = cells[cells.length - 1];
    return { cells: cells, key: drag.start.r + "," + drag.start.c + ":" + end.r + "," + end.c };
  }

  function paint() {
    if (!puzzle) {
      return;
    }
    var answers = {};
    if (showAnswers) {
      puzzle.placements.forEach(function (placement) {
        placement.cells.forEach(function (cell) {
          answers[cellKey(cell.r, cell.c)] = true;
        });
      });
    }
    for (var i = 0; i < cellEls.length; i += 1) {
      var cell = cellEls[i];
      var key = cellKey(cell.dataset.r, cell.dataset.c);
      cell.classList.toggle("is-found", !!puzzle.foundCells[key]);
      cell.classList.toggle("is-answer", !!answers[key]);
    }
    syncAnswerOverlay();
    applySelectionHighlight(puzzle.selection || []);
    Array.prototype.forEach.call(wordList.children, function (item) {
      var word = item.dataset.word;
      var colorIndex = puzzle.wordColors[word];
      var isFound = !!puzzle.found[word];
      var isColored = isFound || showAnswers;
      item.classList.toggle("is-found", isFound);
      item.classList.toggle("is-answer-shown", showAnswers && !isFound);
      for (var c = 0; c < WORD_COLORS; c += 1) {
        item.classList.toggle("pill-c" + c, isColored && colorIndex === c);
      }
    });
    var done = Object.keys(puzzle.found).length === puzzle.entries.length;
    celebration.hidden = !done;
    answerToggle.textContent = showAnswers ? "Hide Answer Key" : "Show Answer Key";
    answerToggle.setAttribute("aria-pressed", showAnswers ? "true" : "false");
  }

  function renderPuzzle() {
    drag = null;
    pendingMove = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    selectedEls = [];
    cellEls = [];

    var size = puzzle.grid.length;
    var isEasy = size <= 10;
    title.textContent = puzzle.topic + " Word Search";
    if (sheetNote) {
      sheetNote.textContent = isEasy
        ? "Find each word in the grid. Words run left-to-right, top-to-bottom, or diagonally to the right."
        : "Find each word in the grid. Words may run across, down, on any diagonal, and backward.";
    }
    if (dragTip) {
      dragTip.textContent = isEasy
        ? "Tip: Drag left-to-right, top-to-bottom, or diagonally down-right and up-right!"
        : "Tip: Words can go in all 8 directions—forward, backward, vertical, and all four diagonals!";
    }
    gridEl.style.gridTemplateColumns = "repeat(" + size + ", 1fr)";
    gridEl.innerHTML = "";
    resetOverlay(size);

    puzzle.grid.forEach(function (row, rowIndex) {
      row.forEach(function (letter, colIndex) {
        var cell = document.createElement("div");
        cell.className = "cell";
        cell.textContent = letter;
        cell.dataset.r = String(rowIndex);
        cell.dataset.c = String(colIndex);
        cell.setAttribute("role", "gridcell");
        gridEl.appendChild(cell);
        cellEls.push(cell);
      });
    });

    var sorted = puzzle.entries.slice().sort(function (a, b) {
      return a.word.localeCompare(b.word);
    });
    wordList.innerHTML = "";
    clueList.innerHTML = "";
    sorted.forEach(function (entry) {
      var item = document.createElement("li");
      item.dataset.word = entry.word;
      item.textContent = entry.word;
      wordList.appendChild(item);

      var clue = document.createElement("li");
      var strong = document.createElement("strong");
      strong.textContent = entry.word;
      clue.appendChild(strong);
      clue.appendChild(document.createTextNode(" — " + entry.clue));
      clueList.appendChild(clue);
    });

    sheet.hidden = false;
    answerToggle.disabled = false;
    printButton.disabled = false;
    celebration.hidden = true;
    paint();
  }

  function lettersFor(cells) {
    return cells.map(function (cell) {
      return puzzle.grid[cell.r][cell.c];
    }).join("");
  }

  function finishSelection() {
    if (!puzzle || !puzzle.selection || puzzle.selection.length < 3) {
      if (puzzle) {
        puzzle.selection = [];
        applySelectionHighlight([]);
      }
      return;
    }
    var forward = lettersFor(puzzle.selection);
    var backward = forward.split("").reverse().join("");
    var match = puzzle.entries.find(function (entry) {
      return !puzzle.found[entry.word] && (entry.word === forward || entry.word === backward);
    });
    if (match) {
      var colorIndex = puzzle.wordColors[match.word] || 0;
      puzzle.found[match.word] = true;
      puzzle.selection.forEach(function (cell) {
        puzzle.foundCells[cellKey(cell.r, cell.c)] = true;
      });
      addFoundLine(puzzle.selection[0], puzzle.selection[puzzle.selection.length - 1], colorIndex);
      puzzle.selection = [];
      paint();
      return;
    }
    puzzle.selection = [];
    applySelectionHighlight([]);
  }

  function cellFromClientPoint(clientX, clientY) {
    var rect = gridEl.getBoundingClientRect();
    var size = puzzle.grid.length;
    if (!rect.width || !rect.height) {
      return null;
    }
    var c = Math.floor(((clientX - rect.left) / rect.width) * size);
    var r = Math.floor(((clientY - rect.top) / rect.height) * size);
    if (r < 0 || c < 0 || r >= size || c >= size) {
      return null;
    }
    return { r: r, c: c, rect: rect };
  }

  function flushPendingMove() {
    rafId = 0;
    if (!drag || !pendingMove) {
      return;
    }
    var coords = pendingMove;
    pendingMove = null;
    drag.rect = gridEl.getBoundingClientRect();
    var result = snapSelectionFromPoint(coords.x, coords.y);
    if (result.key === drag.lastKey) {
      return;
    }
    drag.lastKey = result.key;
    puzzle.selection = result.cells;
    applySelectionHighlight(result.cells);
  }

  function onPointerDown(event) {
    if (!puzzle || drag) {
      return;
    }
    if (event.pointerType === "mouse" && event.button > 0) {
      return;
    }
    var start = cellFromClientPoint(event.clientX, event.clientY);
    if (!start) {
      return;
    }
    event.preventDefault();
    drag = {
      pointerId: event.pointerId,
      start: { r: start.r, c: start.c },
      rect: start.rect,
      dirIndex: -1,
      lastKey: start.r + "," + start.c
    };
    try {
      gridEl.setPointerCapture(event.pointerId);
    } catch (error) {
      /* Ignore browsers that restrict pointer capture in synthetic events. */
    }
    puzzle.selection = [drag.start];
    applySelectionHighlight(puzzle.selection);
  }

  function onPointerMove(event) {
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    pendingMove = { x: event.clientX, y: event.clientY };
    if (!rafId) {
      rafId = requestAnimationFrame(flushPendingMove);
    }
  }

  function onPointerUp(event) {
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (pendingMove) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      flushPendingMove();
    }
    try {
      if (gridEl.hasPointerCapture && gridEl.hasPointerCapture(event.pointerId)) {
        gridEl.releasePointerCapture(event.pointerId);
      }
    } catch (error) {
      /* Safe cleanup. */
    }
    drag = null;
    finishSelection();
  }

  function onTouchGuard(event) {
    if (puzzle) {
      event.preventDefault();
    }
  }

  function applyPaperSize() {
    var paper = paperSizeSelect.value === "letter" ? "letter" : "a4";
    document.body.dataset.paper = paper;
    sheet.classList.toggle("paper-a4", paper === "a4");
    sheet.classList.toggle("paper-letter", paper === "letter");
  }

  function makePuzzle(event) {
    event.preventDefault();
    setMessage("");
    var size = Number(gridSizeSelect.value);
    var categoryId = categorySelect.value;
    if (!categoryId) {
      setMessage("Please choose a category first!");
      return;
    }

    var entries;
    var topic;
    var commit = null;
    if (categoryId === "custom") {
      var custom = readCustomList();
      if (custom.error) {
        setMessage(custom.error);
        return;
      }
      entries = custom.words;
      topic = custom.topic;
    } else {
      var category = window.PUZZLE_DATA.categories.find(function (item) {
        return item.id === categoryId;
      });
      if (!category) {
        setMessage("That category could not be found.");
        return;
      }
      var picked = window.PuzzleMemory.selectFreshWords(category.id, category.words, WORD_COUNT);
      entries = picked.words;
      topic = category.name;
      commit = picked.commit;
    }

    var placed = buildPuzzle(entries, size);
    if (!placed) {
      setMessage("The grid could not be built. Please try Make Puzzle again.");
      return;
    }
    if (commit) {
      commit();
    }

    var sortedEntries = entries.slice().sort(function (a, b) {
      return a.word.localeCompare(b.word);
    });
    var wordColors = {};
    sortedEntries.forEach(function (entry, index) {
      wordColors[entry.word] = index % WORD_COLORS;
    });

    puzzle = {
      topic: topic,
      entries: entries,
      grid: placed.grid,
      placements: placed.placements,
      wordColors: wordColors,
      found: {},
      foundCells: {},
      selection: []
    };
    renderPuzzle();
  }

  fillCategories();
  buildCustomRows();
  applyPaperSize();

  categorySelect.addEventListener("change", function () {
    var custom = categorySelect.value === "custom";
    customPanel.hidden = !custom;
    setMessage("");
  });
  paperSizeSelect.addEventListener("change", applyPaperSize);
  form.addEventListener("submit", makePuzzle);
  answerToggle.addEventListener("click", function () {
    showAnswers = !showAnswers;
    paint();
  });
  printButton.addEventListener("click", function () {
    window.print();
  });
  gridEl.addEventListener("pointerdown", onPointerDown);
  gridEl.addEventListener("pointermove", onPointerMove);
  gridEl.addEventListener("pointerup", onPointerUp);
  gridEl.addEventListener("pointercancel", onPointerUp);
  gridEl.addEventListener("lostpointercapture", onPointerUp);
  if (gridWrap) {
    gridWrap.addEventListener("touchstart", onTouchGuard, { passive: false });
    gridWrap.addEventListener("touchmove", onTouchGuard, { passive: false });
  }
})();
