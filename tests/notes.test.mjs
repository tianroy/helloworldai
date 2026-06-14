import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

class TestElement {
  constructor(tagName, id = "") {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.dataset = {};
    this.eventHandlers = {};
    this.className = "";
    this.type = "";
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
  }

  set innerHTML(value) {
    this.children = [];
    this._innerHTML = value;

    if (value.includes("note-title") && value.includes("note-preview")) {
      const title = new TestElement("h2");
      title.className = "note-title";
      const preview = new TestElement("p");
      preview.className = "note-preview";
      const meta = new TestElement("div");
      meta.className = "note-meta";
      const tag = new TestElement("span");
      const time = new TestElement("span");
      meta.append(tag);
      meta.append(time);
      this.append(title);
      this.append(preview);
      this.append(meta);
    }
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  append(...elements) {
    this.children.push(...elements);
  }

  addEventListener(eventName, handler) {
    this.eventHandlers[eventName] = handler;
  }

  dispatch(eventName) {
    const handler = this.eventHandlers[eventName];
    if (handler) handler({ target: this });
  }

  click() {
    this.dispatch("click");
  }

  focus() {}

  select() {}

  querySelector(selector) {
    if (!selector.startsWith(".")) return null;
    const className = selector.slice(1);
    return findByClass(this, className)[0] || null;
  }

  querySelectorAll(selector) {
    if (selector === ".note-meta span") {
      const meta = this.querySelector(".note-meta");
      return meta ? meta.children : [];
    }

    if (!selector.startsWith(".")) return [];
    return findByClass(this, selector.slice(1));
  }
}

function findByClass(root, className) {
  const matches = [];
  for (const child of root.children) {
    if ((child.className || "").split(/\s+/).includes(className)) {
      matches.push(child);
    }
    matches.push(...findByClass(child, className));
  }
  return matches;
}

function createDocument() {
  const ids = [
    "noteList",
    "searchInput",
    "titleInput",
    "tagInput",
    "contentInput",
    "saveStatus",
    "editorBody",
    "emptyEditor",
    "newNoteButton",
    "emptyNewNoteButton",
    "duplicateButton",
    "deleteButton"
  ];

  const elements = Object.fromEntries(ids.map((id) => [id, new TestElement("div", id)]));
  elements.searchInput.value = "";
  elements.titleInput.value = "";
  elements.tagInput.value = "";
  elements.contentInput.value = "";

  return {
    elements,
    querySelector(selector) {
      if (!selector.startsWith("#")) return null;
      return elements[selector.slice(1)] || null;
    },
    createElement(tagName) {
      return new TestElement(tagName);
    }
  };
}

function createStorage(seed = {}) {
  return {
    data: { ...seed },
    getItem(key) {
      return this.data[key] || null;
    },
    setItem(key, value) {
      this.data[key] = String(value);
    }
  };
}

function loadApp(seedStorage = {}) {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const document = createDocument();
  const localStorage = createStorage(seedStorage);

  let id = 0;
  const context = {
    document,
    localStorage,
    crypto: { randomUUID: () => `test-note-${++id}` },
    Intl,
    Date,
    JSON,
    Array,
    Boolean,
    setTimeout,
    clearTimeout,
    confirm: () => true
  };

  vm.createContext(context);
  vm.runInContext(script, context, { filename: "index.html" });
  return { document, localStorage };
}

function getNotesFromStorage(localStorage) {
  return JSON.parse(localStorage.data["simple-notes-html"]);
}

function visibleTitles(document) {
  return document.elements.noteList.children.map((item) => item.querySelector(".note-title")?.textContent);
}

async function waitForSave() {
  await new Promise((resolve) => setTimeout(resolve, 320));
}

{
  const { document, localStorage } = loadApp();
  assert.equal(getNotesFromStorage(localStorage).length, 2);
  assert.equal(document.elements.noteList.children.length, 2);
  assert.equal(document.elements.contentInput.value.includes("明确本周目标"), true);
}

{
  const { document, localStorage } = loadApp();

  document.elements.newNoteButton.click();
  assert.equal(getNotesFromStorage(localStorage).length, 3);

  document.elements.titleInput.value = "旅行计划";
  document.elements.titleInput.dispatch("input");
  document.elements.tagInput.value = "生活, 清单";
  document.elements.tagInput.dispatch("input");
  document.elements.contentInput.value = "订酒店，确认交通，整理行李。";
  document.elements.contentInput.dispatch("input");
  await waitForSave();

  const saved = getNotesFromStorage(localStorage);
  assert.equal(saved.some((note) => note.title === "旅行计划" && note.tags.includes("生活")), true);

  document.elements.searchInput.value = "旅行";
  document.elements.searchInput.dispatch("input");
  assert.deepEqual(visibleTitles(document), ["旅行计划"]);

  document.elements.duplicateButton.click();
  assert.equal(getNotesFromStorage(localStorage).length, 4);
  assert.equal(getNotesFromStorage(localStorage)[0].title, "旅行计划 副本");

  document.elements.deleteButton.click();
  assert.equal(getNotesFromStorage(localStorage).length, 3);
}

{
  const firstRun = loadApp();
  document: {
    const document = firstRun.document;
    document.elements.newNoteButton.click();
    document.elements.titleInput.value = "持久化测试";
    document.elements.titleInput.dispatch("input");
    await waitForSave();
  }

  const secondRun = loadApp(firstRun.localStorage.data);
  assert.equal(visibleTitles(secondRun.document).includes("持久化测试"), true);
}

console.log("All note app tests passed.");
