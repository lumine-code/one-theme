const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const packageRoot = path.resolve(__dirname, "../..");

function resolvedColor(container, value) {
  const probe = document.createElement("span");
  probe.style.color = value;
  container.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

function paneItem(title, location) {
  const element = document.createElement("div");
  element.tabIndex = -1;
  const firstInput = document.createElement("input");
  const secondInput = document.createElement("input");
  firstInput.setAttribute("aria-label", `${title} first input`);
  secondInput.setAttribute("aria-label", `${title} second input`);
  element.append(firstInput, secondInput);
  return {
    element,
    firstInput,
    secondInput,
    canCopy: () => false,
    getAllowedLocations: () => [location],
    getTitle: () => title,
  };
}

describe("One focused dock icon colors", () => {
  let bars;

  beforeEach(async () => {
    bars = [];
    attachToDOM(lumine.workspace.getElement());
    lumine.config.set("theme.accentSource", "theme");
    await lumine.packages.activatePackage(packageRoot);
  });

  afterEach(async () => {
    for (const bar of bars) bar.remove();
    for (const mode of ["day", "night"]) {
      await lumine.packages.deactivatePackage(`one-${mode}-ui`);
    }
    await lumine.packages.deactivatePackage("one-theme");
  });

  for (const mode of ["day", "night"]) {
    it(`accents only the selected icon while its pane contains focus in ${mode}`, async () => {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      const centerPane = lumine.workspace.getCenter().getActivePane();
      const centerItem = paneItem("Center document", "center");
      centerPane.addItem(centerItem);
      for (const [location, dock] of Object.entries({
        left: lumine.workspace.getLeftDock(),
        right: lumine.workspace.getRightDock(),
        bottom: lumine.workspace.getBottomDock(),
      })) {
        const pane = dock.getActivePane();
        const item = paneItem("Selected panel", location);
        pane.addItem(item);
        pane.activateItem(item);
        dock.show();
        const bar = document.createElement("ul");
        bar.className = "tab-bar icons-only";
        bar.setAttribute("location", location);
        bar.innerHTML =
          '<li class="tab"><span class="title icon icon-tools"></span></li><li class="tab active"><span class="title icon icon-tools"></span></li>';
        pane.getElement().insertBefore(bar, pane.getElement().firstChild);
        bars.push(bar);
        const inactive = bar.querySelector(".tab:not(.active) .title");
        const selected = bar.querySelector(".tab.active .title");
        const accent = resolvedColor(bar, "var(--accent-indicator-color)");
        const neutralSelected = resolvedColor(bar, "var(--tab-text-color-active)");
        const neutralInactive = resolvedColor(bar, "var(--tab-text-color)");

        centerPane.activateItem(centerItem, { activatePane: true });
        centerItem.firstInput.focus();
        assert.equal(pane.getElement().matches(":focus-within"), false, location);
        assert.equal(getComputedStyle(selected).color, neutralSelected, location);
        assert.notEqual(getComputedStyle(selected).color, accent, location);
        assert.equal(getComputedStyle(inactive).color, neutralInactive, location);

        item.firstInput.focus();
        assert.equal(pane.getElement().matches(":focus-within"), true, location);
        assert.equal(getComputedStyle(selected).color, accent, location);
        assert.equal(getComputedStyle(inactive).color, neutralInactive, location);
        assert.equal(pane.getActiveItem(), item, location);

        item.secondInput.focus();
        assert.equal(document.activeElement, item.secondInput, location);
        assert.equal(getComputedStyle(selected).color, accent, location);

        const selectedTab = selected.closest(".tab");
        assert.notEqual(getComputedStyle(selectedTab, "::before").display, "none", location);
        const wasBlurred = document.body.classList.contains("is-blurred");
        document.body.classList.add("is-blurred");
        try {
          assert.equal(document.activeElement, item.secondInput, location);
          assert.equal(getComputedStyle(selected).color, neutralSelected, location);
          assert.equal(getComputedStyle(inactive).color, neutralInactive, location);
          assert.equal(getComputedStyle(selectedTab, "::before").display, "none", location);
        } finally {
          document.body.classList.toggle("is-blurred", wasBlurred);
        }
        assert.equal(getComputedStyle(selected).color, accent, location);
        assert.notEqual(getComputedStyle(selectedTab, "::before").display, "none", location);

        centerItem.firstInput.focus();
        assert.equal(pane.getActiveItem(), item, location);
        assert.equal(getComputedStyle(selected).color, neutralSelected, location);
        assert.equal(getComputedStyle(inactive).color, neutralInactive, location);

        bar.classList.remove("icons-only");
        const titleColor = getComputedStyle(selected).color;
        assert.equal(titleColor, neutralSelected, location);
        item.firstInput.focus();
        assert.equal(getComputedStyle(selected).color, titleColor, location);
        centerItem.firstInput.focus();
        assert.equal(getComputedStyle(selected).color, titleColor, location);
      }
    });
  }
});
