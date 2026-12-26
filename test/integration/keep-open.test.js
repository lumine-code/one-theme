const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
function appearance(panel) {
  const frame = getComputedStyle(panel);
  const card = getComputedStyle(panel, "::before");
  const list = getComputedStyle(panel.querySelector("ol.list-group"));
  return {
    border: ["Top", "Right", "Bottom", "Left"].map((side) => frame[`border${side}`]),
    cardRadius: card.borderRadius,
    listRadius: list.borderRadius,
    shadow: card.boxShadow,
  };
}

function resolvedShadow(panel, value) {
  const probe = document.createElement("div");
  probe.style.boxShadow = value;
  panel.appendChild(probe);
  try {
    return getComputedStyle(probe).boxShadow;
  } finally {
    probe.remove();
  }
}

async function toggleKeepOpen(model, panel, command) {
  const previous = appearance(panel).shadow;
  let transition;
  const subscription = model.onDidChangeKeepOpen(() => {
    transition = panel
      .getAnimations({ subtree: true })
      .find(
        (animation) =>
          animation.transitionProperty === "box-shadow" &&
          animation.effect.pseudoElement === "::before",
      );
    transition?.pause();
  });
  try {
    await model.runAction(command);
  } finally {
    subscription.dispose();
  }

  const card = getComputedStyle(panel, "::before");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    assert.equal(transition, undefined);
    assert.equal(card.transitionDuration, "0s");
    return;
  }
  assert.notEqual(transition, undefined);
  assert.equal(card.transitionProperty, "box-shadow");
  if (!transition) return;
  const duration = transition.effect.getTiming().duration;
  assert.ok(duration > 0);
  transition.currentTime = duration / 2;
  const intermediate = appearance(panel).shadow;
  assert.notEqual(intermediate, previous);
  transition.finish();
  await transition.finished;
  assert.notEqual(intermediate, appearance(panel).shadow);
}

describe("one-theme keep-open modal shadow", () => {
  for (const theme of ["one-day-ui", "one-night-ui"]) {
    it(`tints and restores the existing shadow without changing borders or radii in ${theme}`, async () => {
      attachToDOM(lumine.workspace.getElement());
      await lumine.packages.activatePackage("one-theme");
      await lumine.packages.activatePackage(theme);
      const host = lumine.workspace.addSelectList({
        items: [{ id: "choice", name: "Choice" }],
        getItemId: (item) => item.id,
        search: { getFilterText: (item) => item.name },
        renderItem: (item) => ({ primary: item.name }),
      });
      try {
        await host.show();
        const model = host.getModel();
        const panel = host.getPanel().getElement();
        assert.equal(getComputedStyle(panel, "::after").backdropFilter, "blur(3px)");
        panel.style.setProperty("--overlay-backdrop-blur", "5px");
        assert.equal(getComputedStyle(panel, "::after").backdropFilter, "blur(5px)");
        panel.style.removeProperty("--overlay-backdrop-blur");
        const normal = appearance(panel);
        assert.equal(normal.cardRadius, "9px");
        assert.equal(normal.listRadius, "6px");
        assert.equal(
          normal.shadow,
          resolvedShadow(
            panel,
            "inset 0 0 0 1px var(--overlay-border-color), 0 4px 12px -4px rgba(0, 0, 0, 0.35), 0 20px 48px -12px rgba(0, 0, 0, 0.55)",
          ),
        );
        const action = model
          .getAvailableActions()
          .find(({ command }) => command === "select-list:toggle-keep-open");
        assert.equal(action.context, "dialog");
        assert.deepEqual(action.keystrokes, ["f12"]);

        await toggleKeepOpen(model, panel, action.command);
        const retained = appearance(panel);
        assert.equal(model.isKeepOpen(), true);
        assert.equal(host.isVisible(), true);
        assert.equal(panel.hasAttribute("keep-open"), true);
        assert.equal(getComputedStyle(panel).outlineStyle, "none");
        assert.deepEqual(retained.border, normal.border);
        assert.equal(retained.cardRadius, normal.cardRadius);
        assert.equal(retained.listRadius, normal.listRadius);
        assert.notEqual(retained.shadow, normal.shadow);
        assert.equal(
          retained.shadow,
          resolvedShadow(
            panel,
            "inset 0 0 0 1px var(--overlay-border-color), 0 4px 12px -4px color-mix(in srgb, var(--accent-indicator-color) 55%, transparent), 0 20px 48px -12px color-mix(in srgb, var(--accent-indicator-color) 45%, transparent)",
          ),
        );

        await toggleKeepOpen(model, panel, action.command);
        assert.equal(model.isKeepOpen(), false);
        assert.equal(panel.hasAttribute("keep-open"), false);
        assert.deepEqual(appearance(panel), normal);
      } finally {
        await host.destroy();
        await lumine.packages.deactivatePackage(theme);
        await lumine.packages.deactivatePackage("one-theme");
      }
    });
  }
});
