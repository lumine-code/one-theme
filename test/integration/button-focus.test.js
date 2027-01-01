const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { ipcRenderer } = require("electron");

const classes = [
  "btn",
  "btn btn-default",
  "btn btn-primary",
  "btn btn-info",
  "btn btn-success",
  "btn btn-warning",
  "btn btn-error",
  "btn selected",
  "btn active",
  "btn focus",
];

async function settle() {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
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
}

async function tab(backwards = false) {
  for (const type of ["keyDown", "keyUp"]) {
    await ipcRenderer.invoke("lumine:window", "sendInputEvent", {
      type,
      keyCode: "Tab",
      modifiers: backwards ? ["shift"] : [],
    });
  }
  await settle();
}

describe("one-theme button focus indication", () => {
  afterEach(async () => {
    for (const mode of ["day", "night"]) {
      await lumine.packages.deactivatePackage(`one-${mode}-ui`);
    }
    await lumine.packages.deactivatePackage("one-theme");
  });

  for (const mode of ["day", "night"]) {
    it(`keeps the error hover gradient distinct in ${mode} and clears it on press`, async () => {
      await lumine.packages.activatePackage("one-theme");
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      const fixture = document.createElement("div");
      fixture.className = `theme-one-${mode}-ui`;
      fixture.style.cssText =
        "position:fixed;left:20px;top:40px;width:400px;padding:20px;z-index:100000";
      const button = document.createElement("button");
      button.textContent = "Action";
      const expected = document.createElement("span");
      fixture.append(button, expected);
      document.body.appendChild(fixture);
      try {
        for (const variant of ["info", "success", "warning", "error"]) {
          button.className = "btn btn-" + variant;
          const color = "var(--background-color-" + variant + ")";
          const [top, bottom] =
            variant === "error" && mode === "night" ? ["- 3", "- 5"] : ["+ 5", "+ 3"];
          expected.style.backgroundImage = `linear-gradient(hsl(from ${color} h s calc(l ${top})), hsl(from ${color} h s calc(l ${bottom})))`;
          await mouse("mouseMove", button);
          await settle();
          assert.ok(button.matches(":hover"));
          const gradient = getComputedStyle(expected).backgroundImage;
          assert.notEqual(gradient, "none");
          assert.equal(getComputedStyle(button).backgroundImage, gradient, variant);
          await mouse("mouseDown", button);
          try {
            await settle();
            assert.equal(getComputedStyle(button).backgroundImage, "none", variant);
          } finally {
            await mouse("mouseUp", button);
          }
        }
      } finally {
        fixture.remove();
      }
    });

    it(
      `preserves pointer focus and reserves button rings for keyboard navigation in ${mode}`,
      { timeout: 30000 },
      async () => {
        await lumine.packages.activatePackage("one-theme");
        await lumine.packages.activatePackage(`one-${mode}-ui`);
        const fixture = document.createElement("div");
        fixture.style.cssText =
          "position:fixed;left:20px;top:40px;width:400px;padding:20px;z-index:100000;background:var(--base-background-color)";
        const previous = document.createElement("button");
        previous.textContent = "Previous";
        const container = document.createElement("div");
        fixture.append(previous, container);
        document.body.appendChild(fixture);
        try {
          for (const context of ["", "btn-group", "panel-heading"]) {
            container.className = context;
            for (const className of classes) {
              const button = document.createElement("button");
              button.className = className;
              button.textContent = "Action";
              container.appendChild(button);
              const resting = getComputedStyle(button);
              const restingShadow = resting.boxShadow;
              const restingBorder = resting.borderTopColor;
              await mouse("mouseMove", button);
              await mouse("mouseDown", button);
              await mouse("mouseUp", button);
              await mouse("mouseMove", previous);
              await settle();
              const label = `${context || "standalone"} ${className}`;
              assert.equal(document.activeElement, button, label);
              assert.equal(button.matches(":focus-visible"), false, label);
              const pointer = getComputedStyle(button);
              assert.equal(pointer.outlineStyle, "none", label);
              assert.equal(pointer.boxShadow, restingShadow, label);
              assert.equal(pointer.borderTopColor, restingBorder, label);
              await tab(true);
              assert.equal(document.activeElement, previous, label);
              await tab();
              assert.equal(document.activeElement, button, label);
              assert.equal(button.matches(":focus-visible"), true, label);
              const keyboard = getComputedStyle(button);
              assert.equal(
                keyboard.boxShadow !== restingShadow || keyboard.outlineStyle !== "none",
                true,
                label,
              );
              assert.equal(
                button.classList.contains("selected"),
                className.includes("selected"),
                label,
              );
              button.remove();
            }
          }
        } finally {
          fixture.remove();
        }
      },
    );
  }
});
