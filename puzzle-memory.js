/**
 * Shared anti-repeat memory for Kids Puzzle Hub.
 * Word Search and later tools read the same localStorage record
 * so a category does not repeat words until its list is used up.
 */
(function (root) {
  var STORAGE_KEY = "kidsPuzzleHub.playedWords";

  function readBank() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var data = raw ? JSON.parse(raw) : {};
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        return {};
      }
      return data;
    } catch (error) {
      return {};
    }
  }

  function writeBank(bank) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bank));
    } catch (error) {
      /* Private browsing can block storage; the puzzle still works. */
    }
  }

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

  /**
   * Choose `count` words that have not been played in this category.
   * Call `commit` only after the puzzle is successfully built.
   * If fewer than `count` fresh words remain, the category memory resets.
   */
  function selectFreshWords(categoryId, words, count) {
    var bank = readBank();
    var played = Array.isArray(bank[categoryId]) ? bank[categoryId].slice() : [];
    var playedSet = {};
    played.forEach(function (word) {
      playedSet[word] = true;
    });

    var fresh = words.filter(function (entry) {
      return !playedSet[entry.word];
    });
    var reset = false;
    if (fresh.length < count) {
      fresh = words.slice();
      played = [];
      reset = true;
    }

    var chosen = shuffle(fresh).slice(0, count);

    return {
      words: chosen,
      reset: reset,
      commit: function () {
        var latest = readBank();
        var base = reset ? [] : played;
        latest[categoryId] = base.concat(chosen.map(function (entry) {
          return entry.word;
        }));
        writeBank(latest);
      }
    };
  }

  root.PuzzleMemory = {
    storageKey: STORAGE_KEY,
    selectFreshWords: selectFreshWords
  };
})(typeof window !== "undefined" ? window : globalThis);
