(function () {
  var themeSelect = document.getElementById("theme");
  var difficultySelect = document.getElementById("difficulty");
  var paperSizeSelect = document.getElementById("paper-size");
  var form = document.getElementById("maze-form");
  var customPanel = document.getElementById("custom-panel");
  var customTitle = document.getElementById("custom-title");
  var customStartName = document.getElementById("custom-start-name");
  var customEndEmoji = document.getElementById("custom-end-emoji");
  var customLine1 = document.getElementById("custom-line-1");
  var customLine2 = document.getElementById("custom-line-2");
  var customLine3 = document.getElementById("custom-line-3");
  var message = document.getElementById("form-message");
  var sheet = document.getElementById("sheet");
  var mazeTitle = document.getElementById("maze-title");
  var storyLines = document.getElementById("story-lines");
  var storyStartBadge = document.getElementById("story-start-badge");
  var storyEndBadge = document.getElementById("story-end-badge");
  var canvas = document.getElementById("maze-canvas");
  var ctx = canvas.getContext("2d");
  var resetPathButton = document.getElementById("reset-path-button");
  var answerToggle = document.getElementById("answer-toggle");
  var printButton = document.getElementById("print-button");
  var celebration = document.getElementById("celebration");

  var maze = null;
  var showAnswers = false;
  var playerPath = [];
  var won = false;
  var dragging = false;
  var activePointerId = null;
  var layout = null;
  var printMode = false;

  /* Wall index order: 0 = top, 1 = right, 2 = bottom, 3 = left */
  var DIRS = [
    { dr: -1, dc: 0, wall: 0, opp: 2 },
    { dr: 0, dc: 1, wall: 1, opp: 3 },
    { dr: 1, dc: 0, wall: 2, opp: 0 },
    { dr: 0, dc: -1, wall: 3, opp: 1 }
  ];

  function setMessage(text) {
    message.textContent = text || "";
  }

  function fillThemes() {
    var data = window.PUZZLE_DATA;
    if (!data || !Array.isArray(data.mazeThemes)) {
      setMessage("Story themes could not be loaded.");
      return;
    }
    data.mazeThemes.forEach(function (theme) {
      var option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.title;
      themeSelect.appendChild(option);
    });
    var custom = document.createElement("option");
    custom.value = "custom";
    custom.textContent = "+ Create Custom Story";
    themeSelect.appendChild(custom);
  }

  function readCustomStory() {
    var title = customTitle.value.trim();
    var startName = customStartName.value.trim();
    var endEmoji = customEndEmoji.value;
    var lines = [
      customLine1.value.trim(),
      customLine2.value.trim(),
      customLine3.value.trim()
    ];
    if (!title) {
      return { error: "Enter a title for your custom story." };
    }
    if (!startName) {
      return { error: "Enter a start name badge (for example: Explorer)." };
    }
    if (!lines[0] || !lines[1] || !lines[2]) {
      return { error: "Please fill in all three short story lines." };
    }
    return {
      title: title,
      story: lines,
      startName: startName,
      endEmoji: endEmoji || "💎"
    };
  }

  /* Iterative Recursive Backtracker (DFS) so even 20x20 mazes never overflow the stack. */
  function generateMazeGrid(size) {
    var grid = [];
    for (var r = 0; r < size; r += 1) {
      var row = [];
      for (var c = 0; c < size; c += 1) {
        row.push({ r: r, c: c, walls: [true, true, true, true], visited: false });
      }
      grid.push(row);
    }

    var stack = [grid[0][0]];
    grid[0][0].visited = true;

    while (stack.length > 0) {
      var current = stack[stack.length - 1];
      var neighbors = [];
      for (var i = 0; i < DIRS.length; i += 1) {
        var d = DIRS[i];
        var nr = current.r + d.dr;
        var nc = current.c + d.dc;
        if (nr >= 0 && nc >= 0 && nr < size && nc < size && !grid[nr][nc].visited) {
          neighbors.push({ cell: grid[nr][nc], dir: d });
        }
      }
      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }
      var pick = neighbors[Math.floor(Math.random() * neighbors.length)];
      current.walls[pick.dir.wall] = false;
      pick.cell.walls[pick.dir.opp] = false;
      pick.cell.visited = true;
      stack.push(pick.cell);
    }

    /* Open entrance at top of (0,0) and exit at bottom of (size-1,size-1). */
    grid[0][0].walls[0] = false;
    grid[size - 1][size - 1].walls[2] = false;

    return grid;
  }

  function solveMaze(grid) {
    var size = grid.length;
    var visited = [];
    for (var r = 0; r < size; r += 1) {
      visited.push(new Array(size).fill(false));
    }
    var parent = {};
    var queue = [{ r: 0, c: 0 }];
    visited[0][0] = true;
    var found = false;

    for (var head = 0; head < queue.length; head += 1) {
      var cur = queue[head];
      if (cur.r === size - 1 && cur.c === size - 1) {
        found = true;
        break;
      }
      var cell = grid[cur.r][cur.c];
      for (var i = 0; i < DIRS.length; i += 1) {
        var d = DIRS[i];
        if (cell.walls[d.wall]) {
          continue;
        }
        var nr = cur.r + d.dr;
        var nc = cur.c + d.dc;
        if (nr < 0 || nc < 0 || nr >= size || nc >= size || visited[nr][nc]) {
          continue;
        }
        visited[nr][nc] = true;
        parent[nr + "," + nc] = cur;
        queue.push({ r: nr, c: nc });
      }
    }

    var path = [];
    if (found) {
      var node = { r: size - 1, c: size - 1 };
      while (node) {
        path.push(node);
        node = parent[node.r + "," + node.c] || null;
      }
      path.reverse();
    }
    return path;
  }

  function canMoveBetween(grid, r1, c1, r2, c2) {
    var size = grid.length;
    if (r2 < 0 || c2 < 0 || r2 >= size || c2 >= size) {
      return false;
    }
    var dr = r2 - r1;
    var dc = c2 - c1;
    if (Math.abs(dr) + Math.abs(dc) !== 1) {
      return false;
    }
    for (var i = 0; i < DIRS.length; i += 1) {
      var d = DIRS[i];
      if (d.dr === dr && d.dc === dc) {
        return !grid[r1][c1].walls[d.wall];
      }
    }
    return false;
  }

  function computeLayout() {
    if (!maze) {
      return null;
    }
    var wrap = canvas.parentElement;
    var available = wrap ? wrap.clientWidth : 580;
    var maxSide = printMode ? 520 : Math.min(available || 580, 620);
    var size = maze.size;
    var padX = printMode ? 18 : (maxSide < 420 ? 10 : 22);
    var padTop = 52;
    var padBottom = 56;
    var boardPx = Math.max(160, Math.floor((maxSide - padX * 2) / size) * size);
    var cellPx = boardPx / size;
    var cssW = boardPx + padX * 2;
    var cssH = boardPx + padTop + padBottom;
    return {
      cssW: cssW,
      cssH: cssH,
      padX: padX,
      padTop: padTop,
      padBottom: padBottom,
      boardPx: boardPx,
      cellPx: cellPx
    };
  }

  function roundRectPath(x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function cellCenter(r, c) {
    return {
      x: layout.padX + (c + 0.5) * layout.cellPx,
      y: layout.padTop + (r + 0.5) * layout.cellPx
    };
  }

  function drawPathLine(path, stroke, width, dashed) {
    if (!path || path.length === 0) {
      return;
    }
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (dashed) {
      ctx.setLineDash(dashed);
    }
    ctx.beginPath();
    for (var i = 0; i < path.length; i += 1) {
      var pt = cellCenter(path[i].r, path[i].c);
      if (i === 0) {
        ctx.moveTo(pt.x, pt.y);
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawStartBadge(isBW) {
    var entranceX = layout.padX + layout.cellPx * 0.5;
    var badgeLabel = maze.startName;
    ctx.save();
    ctx.font = (isBW ? "700 12px Arial, Helvetica, sans-serif" : "700 13px 'Fredoka', 'Trebuchet MS', sans-serif");
    var textW = ctx.measureText(badgeLabel).width;
    var pillW = Math.max(66, textW + 22);
    var pillH = 26;
    var pillX = Math.max(6, Math.min(layout.cssW - pillW - 6, entranceX - pillW / 2));
    var pillY = 8;

    roundRectPath(pillX, pillY, pillW, pillH, 13);
    if (isBW) {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#000000";
      ctx.stroke();
      ctx.fillStyle = "#000000";
    } else {
      ctx.fillStyle = "#2ec492";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#159469";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, pillX + pillW / 2, pillY + pillH / 2 + 0.5);

    /* Small downward arrow pointing straight into the maze entrance. */
    var arrowTop = pillY + pillH + 2;
    var arrowBottom = layout.padTop - 3;
    ctx.strokeStyle = isBW ? "#000000" : "#159469";
    ctx.lineWidth = isBW ? 1.8 : 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(entranceX, arrowTop);
    ctx.lineTo(entranceX, arrowBottom);
    ctx.moveTo(entranceX - 4.5, arrowBottom - 4.5);
    ctx.lineTo(entranceX, arrowBottom);
    ctx.lineTo(entranceX + 4.5, arrowBottom - 4.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawEndPrize(isBW) {
    var exitX = layout.padX + (maze.size - 0.5) * layout.cellPx;
    var arrowTop = layout.padTop + layout.boardPx + 3;
    var circleR = 17;
    var circleY = arrowTop + 12 + circleR;

    ctx.save();
    /* Downward exit arrow. */
    ctx.strokeStyle = isBW ? "#000000" : "#dc4367";
    ctx.lineWidth = isBW ? 1.8 : 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(exitX, arrowTop);
    ctx.lineTo(exitX, circleY - circleR - 2);
    ctx.moveTo(exitX - 4.5, circleY - circleR - 6.5);
    ctx.lineTo(exitX, circleY - circleR - 2);
    ctx.lineTo(exitX + 4.5, circleY - circleR - 6.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(exitX, circleY, circleR, 0, Math.PI * 2);
    if (isBW) {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#000000";
      ctx.stroke();
    } else {
      ctx.fillStyle = won ? "#fff3c4" : "#ffe5ec";
      ctx.fill();
      ctx.lineWidth = won ? 3 : 2.2;
      ctx.strokeStyle = won ? "#d19000" : "#ff6b8b";
      ctx.stroke();
    }

    ctx.font = "20px 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#000000";
    ctx.fillText(maze.endEmoji, exitX, circleY + 1);
    ctx.restore();
  }

  function drawMaze(forcePrint) {
    if (!maze) {
      return;
    }
    var isBW = !!forcePrint || printMode;
    layout = computeLayout();
    var dpr = isBW ? 2 : Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(layout.cssW * dpr);
    canvas.height = Math.round(layout.cssH * dpr);
    canvas.style.width = layout.cssW + "px";
    canvas.style.height = layout.cssH + "px";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, layout.cssW, layout.cssH);

    /* Background */
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, layout.cssW, layout.cssH);

    /* Subtle start & exit cell tints on screen only */
    if (!isBW) {
      ctx.fillStyle = "rgba(46, 196, 146, 0.16)";
      ctx.fillRect(layout.padX, layout.padTop, layout.cellPx, layout.cellPx);
      ctx.fillStyle = "rgba(255, 107, 139, 0.16)";
      ctx.fillRect(
        layout.padX + (maze.size - 1) * layout.cellPx,
        layout.padTop + (maze.size - 1) * layout.cellPx,
        layout.cellPx,
        layout.cellPx
      );
    }

    /* Answer Key solution path */
    if (showAnswers && maze.solution && maze.solution.length > 1) {
      var solWidth = Math.max(3, layout.cellPx * (isBW ? 0.24 : 0.3));
      var dashLen = Math.max(4, layout.cellPx * 0.28);
      drawPathLine(
        maze.solution,
        isBW ? "#555555" : "#2ec492",
        solWidth,
        [dashLen, dashLen * 0.85]
      );
    }

    /* Player drawn path (screen only so printed worksheets stay clean) */
    if (!isBW && playerPath.length > 0) {
      if (playerPath.length > 1) {
        drawPathLine(
          playerPath,
          won ? "#f5b700" : "#34b3f1",
          Math.max(4, layout.cellPx * 0.34),
          null
        );
      }
      var head = cellCenter(
        playerPath[playerPath.length - 1].r,
        playerPath[playerPath.length - 1].c
      );
      ctx.beginPath();
      ctx.arc(head.x, head.y, Math.max(4.5, layout.cellPx * 0.24), 0, Math.PI * 2);
      ctx.fillStyle = won ? "#d19000" : "#ff6b8b";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    /* Maze walls */
    var wallWidth = isBW
      ? (maze.size >= 20 ? 1.8 : 2.3)
      : (maze.size >= 20 ? 2.4 : maze.size >= 15 ? 2.8 : 3.2);
    ctx.strokeStyle = isBW ? "#000000" : "#27304d";
    ctx.lineWidth = wallWidth;
    ctx.lineCap = "round";
    ctx.beginPath();

    for (var r = 0; r < maze.size; r += 1) {
      for (var c = 0; c < maze.size; c += 1) {
        var cell = maze.grid[r][c];
        var x = layout.padX + c * layout.cellPx;
        var y = layout.padTop + r * layout.cellPx;
        var s = layout.cellPx;
        if (cell.walls[0]) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + s, y);
        }
        if (cell.walls[3]) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + s);
        }
        if (r === maze.size - 1 && cell.walls[2]) {
          ctx.moveTo(x, y + s);
          ctx.lineTo(x + s, y + s);
        }
        if (c === maze.size - 1 && cell.walls[1]) {
          ctx.moveTo(x + s, y);
          ctx.lineTo(x + s, y + s);
        }
      }
    }
    ctx.stroke();

    drawStartBadge(isBW);
    drawEndPrize(isBW);
  }

  function updateUIState() {
    answerToggle.textContent = showAnswers ? "Hide Answer Key" : "Show Answer Key";
    answerToggle.setAttribute("aria-pressed", showAnswers ? "true" : "false");
    if (won && maze) {
      celebration.textContent = "🎉 Hooray! " + maze.startName + " reached the " + maze.endEmoji + " prize! ⭐";
      celebration.hidden = false;
    } else {
      celebration.hidden = true;
    }
  }

  function resetPlayerPath() {
    if (!maze) {
      return;
    }
    playerPath = [{ r: 0, c: 0 }];
    won = false;
    updateUIState();
    drawMaze(false);
  }

  function tryStepTo(nr, nc) {
    if (!maze || won) {
      return false;
    }
    var len = playerPath.length;
    if (!len) {
      return false;
    }
    var head = playerPath[len - 1];
    if (head.r === nr && head.c === nc) {
      return false;
    }

    /* Smooth backtrack if stepping onto the previous cell. */
    if (len >= 2) {
      var prev = playerPath[len - 2];
      if (prev.r === nr && prev.c === nc) {
        playerPath.pop();
        drawMaze(false);
        return true;
      }
    }

    if (!canMoveBetween(maze.grid, head.r, head.c, nr, nc)) {
      return false;
    }

    /* If jumping back onto an earlier cell in our path, trim cleanly. */
    for (var i = 0; i < len - 1; i += 1) {
      if (playerPath[i].r === nr && playerPath[i].c === nc) {
        playerPath = playerPath.slice(0, i + 1);
        drawMaze(false);
        return true;
      }
    }

    playerPath.push({ r: nr, c: nc });
    if (nr === maze.size - 1 && nc === maze.size - 1) {
      won = true;
      updateUIState();
    }
    drawMaze(false);
    return true;
  }

  function stepStraightToward(targetR, targetC) {
    if (!maze || won || !playerPath.length) {
      return;
    }
    var guard = maze.size * 2;
    while (guard > 0) {
      guard -= 1;
      var head = playerPath[playerPath.length - 1];
      if (head.r === targetR && head.c === targetC) {
        break;
      }
      var dr = targetR - head.r;
      var dc = targetC - head.c;
      var moved = false;
      if (Math.abs(dr) >= Math.abs(dc)) {
        if (dr !== 0 && tryStepTo(head.r + Math.sign(dr), head.c)) {
          moved = true;
        } else if (dc !== 0 && tryStepTo(head.r, head.c + Math.sign(dc))) {
          moved = true;
        }
      } else {
        if (dc !== 0 && tryStepTo(head.r, head.c + Math.sign(dc))) {
          moved = true;
        } else if (dr !== 0 && tryStepTo(head.r + Math.sign(dr), head.c)) {
          moved = true;
        }
      }
      if (!moved || won) {
        break;
      }
    }
  }

  function cellFromPointerEvent(event) {
    if (!layout || !maze) {
      return null;
    }
    var rect = canvas.getBoundingClientRect();
    var scaleX = layout.cssW / rect.width;
    var scaleY = layout.cssH / rect.height;
    var x = (event.clientX - rect.left) * scaleX;
    var y = (event.clientY - rect.top) * scaleY;
    var c = Math.floor((x - layout.padX) / layout.cellPx);
    var r = Math.floor((y - layout.padTop) / layout.cellPx);
    if (r < 0 || c < 0 || r >= maze.size || c >= maze.size) {
      return null;
    }
    return { r: r, c: c };
  }

  function onPointerDown(event) {
    if (!maze || won || activePointerId !== null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button > 0) {
      return;
    }
    var cell = cellFromPointerEvent(event);
    if (!cell) {
      return;
    }
    event.preventDefault();
    canvas.focus({ preventScroll: true });

    /* Allow dragging from current head, OR clicking any cell on the drawn path to rewind there. */
    for (var i = 0; i < playerPath.length; i += 1) {
      if (playerPath[i].r === cell.r && playerPath[i].c === cell.c) {
        playerPath = playerPath.slice(0, i + 1);
        drawMaze(false);
        dragging = true;
        activePointerId = event.pointerId;
        break;
      }
    }

    if (!dragging) {
      var head = playerPath[playerPath.length - 1];
      if (canMoveBetween(maze.grid, head.r, head.c, cell.r, cell.c)) {
        tryStepTo(cell.r, cell.c);
        dragging = true;
        activePointerId = event.pointerId;
      }
    }

    if (dragging) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* Ignore synthetic pointer capture restrictions. */
      }
    }
  }

  function onPointerMove(event) {
    if (!dragging || event.pointerId !== activePointerId || !maze || won) {
      return;
    }
    event.preventDefault();
    var cell = cellFromPointerEvent(event);
    if (!cell) {
      return;
    }
    stepStraightToward(cell.r, cell.c);
  }

  function onPointerUp(event) {
    if (event.pointerId !== activePointerId) {
      return;
    }
    try {
      if (canvas.hasPointerCapture && canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    } catch (error) {
      /* Safe cleanup. */
    }
    dragging = false;
    activePointerId = null;
  }

  function onKeyDown(event) {
    if (!maze || won) {
      return;
    }
    var target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) {
      return;
    }
    var move = null;
    if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
      move = { dr: -1, dc: 0 };
    } else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
      move = { dr: 1, dc: 0 };
    } else if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
      move = { dr: 0, dc: -1 };
    } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
      move = { dr: 0, dc: 1 };
    }
    if (!move) {
      return;
    }
    event.preventDefault();
    var head = playerPath[playerPath.length - 1];
    tryStepTo(head.r + move.dr, head.c + move.dc);
  }

  function applyPaperSize() {
    var paper = paperSizeSelect.value === "letter" ? "letter" : "a4";
    document.body.dataset.paper = paper;
    sheet.classList.toggle("paper-a4", paper === "a4");
    sheet.classList.toggle("paper-letter", paper === "letter");
  }

  function renderStoryCard() {
    mazeTitle.textContent = maze.title;
    storyStartBadge.textContent = "Start: " + maze.startName;
    storyEndBadge.textContent = "Goal: " + maze.endEmoji;
    storyLines.innerHTML = "";
    maze.story.forEach(function (line) {
      var p = document.createElement("p");
      p.textContent = line;
      storyLines.appendChild(p);
    });
  }

  function makeMaze(event) {
    event.preventDefault();
    setMessage("");
    var themeId = themeSelect.value;
    if (!themeId) {
      setMessage("Please choose a story theme first!");
      return;
    }

    var storyData;
    if (themeId === "custom") {
      var custom = readCustomStory();
      if (custom.error) {
        setMessage(custom.error);
        return;
      }
      storyData = custom;
    } else {
      var found = window.PUZZLE_DATA.mazeThemes.find(function (item) {
        return item.id === themeId;
      });
      if (!found) {
        setMessage("That story theme could not be found.");
        return;
      }
      storyData = found;
    }

    var size = Number(difficultySelect.value) || 10;
    var grid = generateMazeGrid(size);
    var solution = solveMaze(grid);

    maze = {
      title: storyData.title,
      story: storyData.story,
      startName: storyData.startName,
      endEmoji: storyData.endEmoji,
      size: size,
      grid: grid,
      solution: solution
    };
    showAnswers = false;
    playerPath = [{ r: 0, c: 0 }];
    won = false;
    dragging = false;
    activePointerId = null;

    renderStoryCard();
    sheet.hidden = false;
    resetPathButton.disabled = false;
    answerToggle.disabled = false;
    printButton.disabled = false;
    updateUIState();
    drawMaze(false);
  }

  fillThemes();
  applyPaperSize();

  themeSelect.addEventListener("change", function () {
    customPanel.hidden = themeSelect.value !== "custom";
    setMessage("");
  });
  paperSizeSelect.addEventListener("change", applyPaperSize);
  form.addEventListener("submit", makeMaze);
  resetPathButton.addEventListener("click", resetPlayerPath);
  answerToggle.addEventListener("click", function () {
    if (!maze) {
      return;
    }
    showAnswers = !showAnswers;
    updateUIState();
    drawMaze(false);
  });
  printButton.addEventListener("click", function () {
    window.print();
  });

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("lostpointercapture", onPointerUp);
  canvas.addEventListener("touchstart", function (event) {
    if (maze) event.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchmove", function (event) {
    if (maze) event.preventDefault();
  }, { passive: false });
  document.addEventListener("keydown", onKeyDown);

  window.addEventListener("resize", function () {
    if (maze && !printMode) {
      drawMaze(false);
    }
  });
  window.addEventListener("beforeprint", function () {
    printMode = true;
    if (maze) {
      drawMaze(true);
    }
  });
  window.addEventListener("afterprint", function () {
    printMode = false;
    if (maze) {
      drawMaze(false);
    }
  });
})();
