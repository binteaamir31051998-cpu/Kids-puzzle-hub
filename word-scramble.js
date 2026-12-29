(function () {
  var WORD_COUNT = 8;
  var ACCENT_COUNT = 8;

  var categorySelect = document.getElementById("category");
  var hintModeSelect = document.getElementById("hint-mode");
  var paperSizeSelect = document.getElementById("paper-size");
  var form = document.getElementById("scramble-form");
  var customPanel = document.getElementById("custom-panel");
  var customRows = document.getElementById("custom-rows");
  var customTitle = document.getElementById("custom-title");
  var message = document.getElementById("form-message");
  var sheet = document.getElementById("sheet");
  var title = document.getElementById("puzzle-title");
  var sheetNote = document.getElementById("sheet-note");
  var scrambleList = document.getElementById("scramble-list");
  var checkButton = document.getElementById("check-button");
  var clearButton = document.getElementById("clear-button");
  var answerToggle = document.getElementById("answer-toggle");
  var printButton = document.getElementById("print-button");
  var scoreMessage = document.getElementById("score-message");

  var puzzle = null;
  var showAnswers = false;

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

  function scrambleWord(word) {
    var letters = word.split("");
    var allSame = letters.every(function (ch) {
      return ch === letters[0];
    });
    if (allSame || letters.length < 2) {
      return word;
    }
    for (var attempt = 0; attempt < 40; attempt += 1) {
      var candidate = shuffle(letters).join("");
      if (candidate !== word) {
        return candidate;
      }
    }
    /* Guaranteed different order if at least two distinct letters exist. */
    for (var shift = 1; shift < letters.length; shift += 1) {
      var rotated = word.slice(shift) + word.slice(0, shift);
      if (rotated !== word) {
        return rotated;
      }
    }
    return word;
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

  function updateHints() {
    if (!puzzle) {
      return;
    }
    var isFirstLetter = hintModeSelect.value === "first-letter";
    if (sheetNote) {
      sheetNote.textContent = isFirstLetter
        ? "Unscramble each word using the first letter hint, then write the correct word in the spaces."
        : "Unscramble each word using the clue, then write the correct word in the spaces.";
    }
    var items = scrambleList.querySelectorAll(".scramble-item");
    for (var i = 0; i < items.length; i += 1) {
      var entry = puzzle.items[i];
      var hintEl = items[i].querySelector(".scramble-hint");
      if (!hintEl || !entry) {
        continue;
      }
      hintEl.classList.toggle("is-first-letter", isFirstLetter);
      if (isFirstLetter) {
        hintEl.innerHTML = "";
        var label = document.createElement("span");
        label.className = "hint-label";
        label.textContent = "💡 Starts with: ";
        var badge = document.createElement("strong");
        badge.className = "first-letter-badge";
        badge.textContent = entry.word.charAt(0);
        hintEl.appendChild(label);
        hintEl.appendChild(badge);
      } else {
        hintEl.textContent = "💡 Clue: " + entry.clue;
      }
    }
  }

  function syncRowTiles(row, entry) {
    var tiles = row.querySelectorAll(".scrambled-tile");
    for (var t = 0; t < tiles.length; t += 1) {
      var used = entry.usedTiles[t] >= 0;
      tiles[t].classList.toggle("is-used", used);
      tiles[t].disabled = used || showAnswers;
      tiles[t].setAttribute("aria-pressed", used ? "true" : "false");
    }
  }

  function releaseBoxSource(entry, boxIdx) {
    var prevTile = entry.boxSource[boxIdx];
    if (prevTile >= 0) {
      entry.usedTiles[prevTile] = -1;
      entry.boxSource[boxIdx] = -1;
    }
  }

  function assignLetterToBox(entry, boxIdx, ch) {
    releaseBoxSource(entry, boxIdx);
    entry.typed[boxIdx] = ch;
    if (!ch) {
      return;
    }
    for (var t = 0; t < entry.scrambled.length; t += 1) {
      if (entry.usedTiles[t] < 0 && entry.scrambled.charAt(t) === ch) {
        entry.usedTiles[t] = boxIdx;
        entry.boxSource[boxIdx] = t;
        break;
      }
    }
  }

  function reconcileUnclaimedBoxes(entry) {
    for (var b = 0; b < entry.typed.length; b += 1) {
      var ch = entry.typed[b];
      if (!ch || entry.boxSource[b] >= 0) {
        continue;
      }
      for (var t = 0; t < entry.scrambled.length; t += 1) {
        if (entry.usedTiles[t] < 0 && entry.scrambled.charAt(t) === ch) {
          entry.usedTiles[t] = b;
          entry.boxSource[b] = t;
          break;
        }
      }
    }
  }

  function resetWordRow(row, entry) {
    if (!row || !entry) {
      return;
    }
    entry.typed = new Array(entry.word.length).fill("");
    entry.boxSource = new Array(entry.word.length).fill(-1);
    entry.usedTiles = new Array(entry.scrambled.length).fill(-1);
    var inputs = row.querySelectorAll(".letter-box");
    for (var j = 0; j < inputs.length; j += 1) {
      inputs[j].value = "";
    }
    syncRowTiles(row, entry);
    clearRowStatus(row);
  }

  function syncAnswerState() {
    if (!puzzle) {
      return;
    }
    var rows = scrambleList.querySelectorAll(".scramble-item");
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      var entry = puzzle.items[i];
      var inputs = row.querySelectorAll(".letter-box");
      var printSlots = row.querySelectorAll(".print-line");
      var statusEl = row.querySelector(".row-status");
      var resetBtn = row.querySelector(".word-reset-btn");

      row.classList.toggle("is-answer-revealed", showAnswers);
      if (showAnswers) {
        row.classList.remove("is-correct", "is-wrong");
        if (statusEl) {
          statusEl.textContent = "";
        }
      }

      if (resetBtn) {
        resetBtn.disabled = showAnswers;
      }

      for (var j = 0; j < inputs.length; j += 1) {
        var box = inputs[j];
        if (showAnswers) {
          box.value = entry.word.charAt(j);
          box.readOnly = true;
        } else {
          box.value = entry.typed[j] || "";
          box.readOnly = false;
        }
        box.classList.toggle("is-filled", !showAnswers && !!entry.typed[j]);
      }

      syncRowTiles(row, entry);

      for (var k = 0; k < printSlots.length; k += 1) {
        printSlots[k].textContent = showAnswers ? entry.word.charAt(k) : "";
      }
    }

    answerToggle.textContent = showAnswers ? "Hide Answer Key" : "Show Answer Key";
    answerToggle.setAttribute("aria-pressed", showAnswers ? "true" : "false");
    checkButton.disabled = showAnswers;
    clearButton.disabled = showAnswers;
    if (showAnswers) {
      scoreMessage.hidden = true;
    }
  }

  function clearRowStatus(row) {
    if (!row) {
      return;
    }
    row.classList.remove("is-correct", "is-wrong");
    var statusEl = row.querySelector(".row-status");
    if (statusEl) {
      statusEl.textContent = "";
    }
    if (!scoreMessage.hidden) {
      scoreMessage.hidden = true;
    }
  }

  function bindLetterInputs(row, entry, inputs) {
    inputs.forEach(function (input, idx) {
      /* Prevent mobile keyboard flash when tapping a filled box to undo. */
      input.addEventListener("pointerdown", function (event) {
        if (!showAnswers && entry.typed[idx]) {
          event.preventDefault();
        }
      });

      /* Tap/click a filled answer box to undo and return its letter tile. */
      input.addEventListener("click", function (event) {
        if (showAnswers || !entry.typed[idx]) {
          return;
        }
        event.preventDefault();
        releaseBoxSource(entry, idx);
        entry.typed[idx] = "";
        input.value = "";
        input.classList.remove("is-filled");
        reconcileUnclaimedBoxes(entry);
        syncRowTiles(row, entry);
        clearRowStatus(row);
        input.blur();
      });

      input.addEventListener("input", function () {
        if (showAnswers) {
          return;
        }
        var cleaned = input.value.toUpperCase().replace(/[^A-Z]/g, "");
        if (!cleaned) {
          input.value = "";
          assignLetterToBox(entry, idx, "");
          input.classList.remove("is-filled");
          reconcileUnclaimedBoxes(entry);
          syncRowTiles(row, entry);
          clearRowStatus(row);
          return;
        }
        /* Handle typing or pasting multiple letters into a box. */
        if (cleaned.length > 1) {
          for (var offset = 0; offset < cleaned.length && idx + offset < inputs.length; offset += 1) {
            var ch = cleaned.charAt(offset);
            inputs[idx + offset].value = ch;
            assignLetterToBox(entry, idx + offset, ch);
            inputs[idx + offset].classList.add("is-filled");
          }
          reconcileUnclaimedBoxes(entry);
          syncRowTiles(row, entry);
          clearRowStatus(row);
          var targetIdx = Math.min(idx + cleaned.length, inputs.length - 1);
          inputs[targetIdx].focus();
          return;
        }
        input.value = cleaned;
        assignLetterToBox(entry, idx, cleaned);
        input.classList.add("is-filled");
        reconcileUnclaimedBoxes(entry);
        syncRowTiles(row, entry);
        clearRowStatus(row);
        if (idx < inputs.length - 1) {
          inputs[idx + 1].focus();
        }
      });

      input.addEventListener("keydown", function (event) {
        if (showAnswers) {
          return;
        }
        if (event.key === "Backspace") {
          if (!input.value && idx > 0) {
            event.preventDefault();
            inputs[idx - 1].focus();
            inputs[idx - 1].value = "";
            assignLetterToBox(entry, idx - 1, "");
            inputs[idx - 1].classList.remove("is-filled");
            reconcileUnclaimedBoxes(entry);
            syncRowTiles(row, entry);
            clearRowStatus(row);
          } else {
            assignLetterToBox(entry, idx, "");
            input.classList.remove("is-filled");
            reconcileUnclaimedBoxes(entry);
            syncRowTiles(row, entry);
            clearRowStatus(row);
          }
        } else if (event.key === "ArrowLeft" && idx > 0) {
          event.preventDefault();
          inputs[idx - 1].focus();
        } else if (event.key === "ArrowRight" && idx < inputs.length - 1) {
          event.preventDefault();
          inputs[idx + 1].focus();
        } else if (event.key === "Enter") {
          event.preventDefault();
          checkAnswers();
        }
      });
    });
  }

  function renderPuzzle() {
    title.textContent = puzzle.topic + " Word Scramble";
    scrambleList.innerHTML = "";

    puzzle.items.forEach(function (entry, index) {
      var accentIndex = index % ACCENT_COUNT;
      var li = document.createElement("li");
      li.className = "scramble-item scramble-c" + accentIndex;

      var header = document.createElement("div");
      header.className = "scramble-row-head";

      var num = document.createElement("span");
      num.className = "scramble-num";
      num.textContent = String(index + 1);

      var tiles = document.createElement("div");
      tiles.className = "scrambled-tiles";
      tiles.setAttribute("role", "group");
      tiles.setAttribute("aria-label", "Scrambled letters for word " + (index + 1));

      var boxesWrap = document.createElement("div");
      boxesWrap.className = "letter-boxes no-print";
      boxesWrap.setAttribute("role", "group");
      boxesWrap.setAttribute("aria-label", "Answer boxes for word " + (index + 1));

      var inputs = [];
      for (var b = 0; b < entry.word.length; b += 1) {
        var box = document.createElement("input");
        box.className = "letter-box";
        box.type = "text";
        box.maxLength = entry.word.length;
        box.inputMode = "text";
        box.autocomplete = "off";
        box.spellcheck = false;
        box.setAttribute("autocapitalize", "characters");
        box.setAttribute("aria-label", "Word " + (index + 1) + " letter " + (b + 1));
        boxesWrap.appendChild(box);
        inputs.push(box);
      }
      bindLetterInputs(li, entry, inputs);

      for (var t = 0; t < entry.scrambled.length; t += 1) {
        (function (tileIdx) {
          var ch = entry.scrambled.charAt(tileIdx);
          var tile = document.createElement("button");
          tile.type = "button";
          tile.className = "scrambled-tile";
          tile.textContent = ch;
          tile.setAttribute("aria-label", "Use letter " + ch);
          tile.setAttribute("aria-pressed", "false");
          tile.addEventListener("click", function () {
            if (showAnswers || entry.usedTiles[tileIdx] >= 0) {
              return;
            }
            var emptyIdx = -1;
            for (var e = 0; e < entry.typed.length; e += 1) {
              if (!entry.typed[e]) {
                emptyIdx = e;
                break;
              }
            }
            if (emptyIdx < 0) {
              return;
            }
            entry.typed[emptyIdx] = ch;
            entry.usedTiles[tileIdx] = emptyIdx;
            entry.boxSource[emptyIdx] = tileIdx;
            inputs[emptyIdx].value = ch;
            inputs[emptyIdx].classList.add("is-filled");
            syncRowTiles(li, entry);
            clearRowStatus(li);
          });
          tiles.appendChild(tile);
        })(t);
      }

      var status = document.createElement("span");
      status.className = "row-status no-print";
      status.setAttribute("aria-live", "polite");

      var resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "word-reset-btn no-print";
      resetBtn.textContent = "↺";
      resetBtn.title = "Reset word " + (index + 1);
      resetBtn.setAttribute("aria-label", "Reset word " + (index + 1));
      resetBtn.addEventListener("click", function () {
        if (showAnswers) {
          return;
        }
        resetWordRow(li, entry);
      });

      header.appendChild(num);
      header.appendChild(tiles);
      header.appendChild(status);
      header.appendChild(resetBtn);

      var hint = document.createElement("p");
      hint.className = "scramble-hint";

      var printLines = document.createElement("div");
      printLines.className = "print-lines";
      printLines.setAttribute("aria-hidden", "true");
      for (var p = 0; p < entry.word.length; p += 1) {
        var slot = document.createElement("span");
        slot.className = "print-line";
        printLines.appendChild(slot);
      }

      li.appendChild(header);
      li.appendChild(hint);
      li.appendChild(boxesWrap);
      li.appendChild(printLines);
      scrambleList.appendChild(li);
    });

    sheet.hidden = false;
    answerToggle.disabled = false;
    printButton.disabled = false;
    scoreMessage.hidden = true;
    scoreMessage.classList.remove("is-perfect");
    updateHints();
    syncAnswerState();
  }

  function checkAnswers() {
    if (!puzzle || showAnswers) {
      return;
    }
    var correct = 0;
    var rows = scrambleList.querySelectorAll(".scramble-item");
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      var entry = puzzle.items[i];
      var guess = entry.typed.join("").toUpperCase();
      var isRight = guess === entry.word;
      row.classList.toggle("is-correct", isRight);
      row.classList.toggle("is-wrong", !isRight);
      var statusEl = row.querySelector(".row-status");
      if (statusEl) {
        statusEl.textContent = isRight ? "✅" : "❌";
        statusEl.setAttribute("aria-label", isRight ? "Correct" : "Try again");
      }
      if (isRight) {
        correct += 1;
      }
    }

    var total = puzzle.items.length;
    var isPerfect = correct === total;
    scoreMessage.hidden = false;
    scoreMessage.classList.toggle("is-perfect", isPerfect);
    if (isPerfect) {
      scoreMessage.textContent = "🎉 Amazing! You got " + correct + " out of " + total + " words right! ⭐";
    } else if (correct >= Math.ceil(total / 2)) {
      scoreMessage.textContent = "⭐ Great effort! You got " + correct + " out of " + total + " right. Check the ❌ words and try again!";
    } else {
      scoreMessage.textContent = "You got " + correct + " out of " + total + " right. Keep trying—you can do it!";
    }
  }

  function clearLetters() {
    if (!puzzle || showAnswers) {
      return;
    }
    var rows = scrambleList.querySelectorAll(".scramble-item");
    for (var i = 0; i < rows.length; i += 1) {
      resetWordRow(rows[i], puzzle.items[i]);
    }
    scoreMessage.hidden = true;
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

    if (commit) {
      commit();
    }

    puzzle = {
      topic: topic,
      items: entries.map(function (entry) {
        var scrambled = scrambleWord(entry.word);
        return {
          word: entry.word,
          clue: entry.clue,
          scrambled: scrambled,
          typed: new Array(entry.word.length).fill(""),
          boxSource: new Array(entry.word.length).fill(-1),
          usedTiles: new Array(scrambled.length).fill(-1)
        };
      })
    };
    showAnswers = false;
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
  hintModeSelect.addEventListener("change", updateHints);
  paperSizeSelect.addEventListener("change", applyPaperSize);
  form.addEventListener("submit", makePuzzle);
  checkButton.addEventListener("click", checkAnswers);
  clearButton.addEventListener("click", clearLetters);
  answerToggle.addEventListener("click", function () {
    if (!puzzle) {
      return;
    }
    showAnswers = !showAnswers;
    syncAnswerState();
  });
  printButton.addEventListener("click", function () {
    window.print();
  });
})();
