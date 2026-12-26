const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { ipcRenderer } = require("electron");
const { name } = require("../../package.json");

const family = name.replace(/-theme$/, "");
const paint = ["color", "backgroundColor", "backgroundImage", "boxShadow", "filter"];
const geometry = [
  "height",
  "lineHeight",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderRadius",
  "borderTopWidth",
  "fontSize",
];

async function settle() {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function mouse(type, element) {
  const rect = element.getBoundingClientRect();
  await ipcRenderer.invoke("lumine:window", "sendInputEvent", {
    type,
    x: Math.round(rect.left + rect.width / 2),
    y: Math.round(rect.top + rect.height / 2),
    button: "left",
    clickCount: 1,
  });
  await settle();
}

function snapshot(element, properties) {
  const style = getComputedStyle(element);
  return Object.fromEntries(properties.map((property) => [property, style[property]]));
}

describe(`${name} accent controls`, () => {
  afterEach(async () => {
    for (const mode of ["day", "night"])
      await lumine.packages.deactivatePackage(`${family}-${mode}-ui`);
    await lumine.packages.deactivatePackage(name);
    await lumine.packages.deactivatePackage("status-bar");
  });

  for (const mode of ["day", "night"]) {
    it(
      `shares primary button paint and preserves status tile geometry in ${mode}`,
      { timeout: 30000 },
      async () => {
        await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
        await lumine.packages.activatePackage(`${family}-${mode}-ui`);
        await lumine.packages.activatePackage("status-bar");
        const fixture = document.createElement("div");
        fixture.style.cssText =
          "position:fixed;left:20px;top:40px;width:600px;padding:20px;z-index:100000;background:var(--base-background-color)";
        fixture.innerHTML =
          '<button>Previous</button><button class="btn btn-primary">Action</button><status-bar class="status-bar"><div class="flexbox-repaint-hack"><div class="status-bar-left"><status-bar-tile class="status-bar-item accent-control" tabindex="0" role="button">Action</status-bar-tile><status-bar-tile class="status-bar-item">Action</status-bar-tile></div></div></status-bar>';
        document.body.appendChild(fixture);
        const previous = fixture.querySelector("button");
        const button = fixture.querySelector(".btn-primary");
        const tile = fixture.querySelector(".accent-control");
        const normal = fixture.querySelector(".status-bar-item:not(.accent-control)");
        const expectedGeometry = snapshot(normal, geometry);
        const compare = (state) => {
          assert.deepEqual(snapshot(tile, paint), snapshot(button, paint), state);
          assert.deepEqual(snapshot(tile, geometry), expectedGeometry, state);
        };
        try {
          await mouse("mouseMove", previous);
          compare("resting");
          const states = {};
          for (const [label, element] of [
            ["button", button],
            ["tile", tile],
          ]) {
            await mouse("mouseMove", element);
            assert.equal(element.matches(":hover"), true, label);
            states[`${label}Hover`] = snapshot(element, paint);
            await mouse("mouseDown", element);
            assert.equal(element.matches(":active"), true, label);
            states[`${label}Active`] = snapshot(element, paint);
            await mouse("mouseMove", previous);
            await mouse("mouseUp", previous);
            element.blur();
          }
          assert.deepEqual(states.tileHover, states.buttonHover, "hover");
          assert.deepEqual(states.tileActive, states.buttonActive, "active");
          previous.focus();
          for (const element of [button, tile]) {
            for (const type of ["keyDown", "keyUp"])
              await ipcRenderer.invoke("lumine:window", "sendInputEvent", {
                type,
                keyCode: "Tab",
              });
            await settle();
            assert.equal(document.activeElement, element);
            assert.equal(element.matches(":focus-visible"), true);
          }
          const focusPaint = paint.filter((property) => property !== "boxShadow");
          const tileFocus = snapshot(tile, focusPaint);
          const ring = getComputedStyle(tile);
          assert.equal(ring.outlineStyle, "solid");
          assert.equal(ring.outlineWidth, "1px");
          assert.equal(ring.outlineOffset, "-1px");
          assert.equal(ring.outlineColor, ring.color);
          assert.notEqual(ring.outlineColor, ring.backgroundColor);
          button.focus();
          await settle();
          assert.deepEqual(tileFocus, snapshot(button, focusPaint), "keyboard focus");
          assert.deepEqual(snapshot(tile, geometry), expectedGeometry, "focused geometry");
        } finally {
          fixture.remove();
        }
      },
    );
  }
});
