const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

function assertClose(actual, expected, precision, context = "") {
  // Compare half a unit at the requested precision after rounding one extra digit.
  const delta = Math.round(Math.abs(actual - expected) * 10 ** (precision + 1));
  assert.ok(
    Number.isFinite(actual) && Number.isFinite(expected) && delta <= 5,
    `${context} Expected ${actual} to match ${expected} at ${precision} decimal places`.trim(),
  );
}

const root = document.documentElement;

// The handful of tokens the day palette keeps monochrome and the night palette
// tints. They are the only reason the two syntax themes ever needed separate
// rule sheets, and they now resolve through --syntax-symbolic-color.
const SYMBOLIC_TOKENS = [
  ["syntax--keyword", "syntax--symbolic"],
  ["syntax--punctuation", "syntax--accessor", "syntax--member"],
  ["syntax--punctuation", "syntax--accessor", "syntax--scope"],
  ["syntax--punctuation", "syntax--embedded"],
  ["syntax--string", "syntax--interpolation"],
];

// Resolve a custom property to the same rgb() string getComputedStyle reports
// for a color, so an expectation never hard-codes a palette value.
function colorOf(variable) {
  return resolvedColor(`var(${variable})`);
}

function resolvedColor(value) {
  const probe = document.createElement("span");
  probe.style.color = value;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

function colorOfToken(classNames, parent = document.body) {
  const token = document.createElement("span");
  token.className = classNames.join(" ");
  parent.appendChild(token);
  const color = getComputedStyle(token).color;
  token.remove();
  return color;
}

function rgbaOf(color, backdrop) {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, 1, 1);
  if (backdrop != null) {
    context.fillStyle = backdrop;
    context.fillRect(0, 0, 1, 1);
  }
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data, (channel) => channel / 255);
}

function contrastRatio(foreground, background, backdrop) {
  const luminanceOf = (channels) => {
    const linear = channels.map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };

  const foregroundChannels = rgbaOf(foreground);
  const backgroundChannels = rgbaOf(background, backdrop);
  const compositedForeground = foregroundChannels
    .slice(0, 3)
    .map(
      (channel, index) =>
        channel * foregroundChannels[3] + backgroundChannels[index] * (1 - foregroundChannels[3]),
    );
  const luminances = [luminanceOf(compositedForeground), luminanceOf(backgroundChannels)].sort(
    (a, b) => b - a,
  );
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

describe("one-theme", () => {
  afterEach(async () => {
    lumine.config.unset("one-theme.tabSizing");
    lumine.config.unset("one-theme.tabMarker");
    lumine.config.unset("one-theme.tabCloseButton");
    lumine.config.unset("one-theme.hideDockButtons");
    await lumine.packages.deactivatePackage("one-day-ui");
    await lumine.packages.deactivatePackage("one-day-syntax");
    await lumine.packages.deactivatePackage("one-night-ui");
    await lumine.packages.deactivatePackage("one-night-syntax");
    await lumine.packages.deactivatePackage("one-theme");
  });

  it("applies its appearance settings as workspace attributes", async () => {
    await lumine.packages.activatePackage("one-theme");
    const workspace = lumine.views.getView(lumine.workspace);

    // Defaults.
    assert.equal(workspace.getAttribute("ui-tabsizing"), "even");
    assert.equal(workspace.getAttribute("ui-tab-marker"), "inset-left");
    assert.equal(workspace.hasAttribute("ui-tab-close-button"), false);
    assert.equal(workspace.hasAttribute("ui-dock-buttons"), false);

    // Changing a setting updates the matching attribute.
    lumine.config.set("one-theme.tabSizing", "Maximum");
    assert.equal(workspace.getAttribute("ui-tabsizing"), "maximum");

    lumine.config.set("one-theme.tabMarker", "top");
    assert.equal(workspace.getAttribute("ui-tab-marker"), "top");

    lumine.config.set("one-theme.tabCloseButton", "Left");
    assert.equal(workspace.getAttribute("ui-tab-close-button"), "left");

    lumine.config.set("one-theme.hideDockButtons", true);
    assert.equal(workspace.getAttribute("ui-dock-buttons"), "hidden");

    assert.equal(root.hasAttribute("ui-tabsizing"), false);
    assert.equal(root.hasAttribute("ui-tab-marker"), false);
    assert.equal(root.hasAttribute("ui-tab-close-button"), false);
    assert.equal(root.hasAttribute("ui-dock-buttons"), false);
  });

  it("removes the attributes when deactivated", async () => {
    await lumine.packages.activatePackage("one-theme");
    const workspace = lumine.views.getView(lumine.workspace);
    lumine.config.set("one-theme.tabCloseButton", "Left");
    lumine.config.set("one-theme.hideDockButtons", true);
    assert.equal(workspace.getAttribute("ui-dock-buttons"), "hidden");

    await lumine.packages.deactivatePackage("one-theme");
    assert.equal(workspace.hasAttribute("ui-tabsizing"), false);
    assert.equal(workspace.hasAttribute("ui-tab-marker"), false);
    assert.equal(workspace.hasAttribute("ui-tab-close-button"), false);
    assert.equal(workspace.hasAttribute("ui-dock-buttons"), false);
  });

  it("clips its animated stripes without moving or replacing native progress", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");
    const progress = document.createElement("progress");
    progress.style.width = "203.5px";
    progress.max = 40;
    progress.textContent = "Loading";
    document.body.appendChild(progress);
    try {
      const bounds = progress.getBoundingClientRect().toJSON();
      assert.equal(progress.position, -1);
      assert.equal(progress.children.length, 0);
      assert.equal(getComputedStyle(progress).overflow, "hidden");
      assert.equal(getComputedStyle(progress, "::before").content, '""');
      const stripe = getComputedStyle(progress, "::before");
      assert.ok(parseFloat(stripe.width) > bounds.width);
      assert.equal(parseFloat(stripe.height), bounds.height);
      const border = getComputedStyle(progress, "::after").boxShadow;
      assert.equal(getComputedStyle(progress).boxShadow, "none");

      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        assert.equal(getComputedStyle(progress).willChange, "transform");
        const animation = progress.getAnimations({ subtree: true })[0];
        assert.equal(animation.effect.pseudoElement, "::before");
        animation.pause();
        for (const time of [0, 312.5, 4999, 5000]) {
          animation.currentTime = time;
          const transform = new DOMMatrix(getComputedStyle(progress, "::before").transform);
          assertClose(transform.m41, (-100 * (time % 5000)) / 5000, 2);
          assert.ok(transform.m41 <= 0);
          assert.ok(parseFloat(stripe.width) + transform.m41 >= bounds.width);
          assert.deepEqual(progress.getBoundingClientRect().toJSON(), bounds);
        }
      } else {
        assert.equal(getComputedStyle(progress).willChange, "auto");
        assert.equal(stripe.animationName, "none");
        assert.notEqual(stripe.backgroundImage, "none");
      }

      progress.value = 10;
      assert.equal(progress.position, 0.25);
      assert.equal(getComputedStyle(progress, "::before").content, "none");
      assert.equal(getComputedStyle(progress, "::after").content, "none");
      assert.equal(progress.getAnimations({ subtree: true }).length, 0);
      assert.equal(getComputedStyle(progress).boxShadow, border);
      assert.equal(getComputedStyle(progress).willChange, "auto");
      assert.deepEqual(progress.getBoundingClientRect().toJSON(), bounds);

      progress.removeAttribute("value");
      assert.equal(progress.position, -1);
      assert.equal(getComputedStyle(progress, "::before").content, '""');
      assert.equal(progress.textContent, "Loading");
      assert.deepEqual(progress.getBoundingClientRect().toJSON(), bounds);
    } finally {
      progress.remove();
    }
  });

  it("reveals tab close buttons when pointer tracking recovers a missing native hover", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");
    const bar = document.createElement("ul");
    bar.className = "tab-bar";
    const tab = document.createElement("li");
    tab.className = "tab";
    tab.style.pointerEvents = "none";
    const close = document.createElement("div");
    close.className = "close-icon";
    close.style.transition = "none";
    tab.appendChild(close);
    bar.appendChild(tab);
    document.body.appendChild(bar);
    try {
      assert.equal(tab.matches(":hover"), false);
      assert.equal(getComputedStyle(close).transform, "matrix(0, 0, 0, 0, 0, 0)");
      tab.classList.add("is-hovered");
      assert.equal(getComputedStyle(close).transform, "matrix(1, 0, 0, 1, 0, 0)");
      tab.classList.remove("is-hovered");
      assert.equal(getComputedStyle(close).transform, "matrix(0, 0, 0, 0, 0, 0)");
    } finally {
      bar.remove();
    }
  });

  it("reveals only the close glyph on focus, persistence and search display", async () => {
    await lumine.packages.activatePackage("one-theme");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const mode of ["day", "night"]) {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      const host = document.createElement("div");
      host.className = "close-icon-host";
      host.style.cssText = "position: fixed; left: -2000px";
      host.innerHTML =
        '<button class="close-icon icon icon-x"></button><button class="icon icon-x"></button>';
      attachToDOM(host);
      try {
        const button = host.firstChild;
        const glyph = () => getComputedStyle(button, "::before");
        const bounds = button.getBoundingClientRect().toJSON();
        const check = (shown) => {
          assert.equal(glyph().transitionDuration, reduced ? "0s" : shown ? "0.16s" : "0.08s");
          for (const animation of button.getAnimations({ subtree: true })) animation.finish();
          assert.equal(
            glyph().transform,
            shown ? "matrix(1, 0, 0, 1, 0, 0)" : "matrix(0, 0, 0, 0, 0, 0)",
          );
          assert.equal(getComputedStyle(button).transform, "none");
          assert.deepEqual(button.getBoundingClientRect().toJSON(), bounds);
        };
        check(false);
        button.focus();
        check(true);
        button.blur();
        check(false);
        host.classList.add("persistent");
        check(true);
        assert.equal(getComputedStyle(host.lastChild, "::before").transform, "none");

        host.className = "";
        button.classList.add("is-hidden");
        check(false);
        button.classList.remove("is-hidden");
        check(true);
        for (const control of host.children) control.classList.add("btn", "btn-default");
        for (const property of ["backgroundColor", "backgroundImage", "borderColor"]) {
          assert.equal(
            getComputedStyle(button)[property],
            getComputedStyle(host.lastChild)[property],
          );
        }

        button.className = "close-icon icon-remove-close";
        button.style.display = "none";
        assert.equal(button.offsetWidth, 0);
        button.style.display = "block";
        assert.equal(glyph().transitionDuration, reduced ? "0s" : "0.16s");
        const transitions = button.getAnimations({ subtree: true });
        assert.deepEqual(
          transitions.map((animation) => animation.transitionProperty),
          reduced ? [] : ["transform"],
        );
      } finally {
        host.remove();
        await lumine.packages.deactivatePackage(`one-${mode}-ui`);
      }
    }
  });

  it("keeps the X visible through the last part of its exit", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const kind of ["button opacity", "host opacity", "display", "hidden", "visibility"]) {
      const host = document.createElement("div");
      host.style.cssText = "position: fixed; left: -2000px";
      const button = document.createElement("button");
      button.className = kind === "display" ? "close-icon icon-remove-close" : "close-icon icon-x";
      if (kind !== "hidden" && kind !== "visibility") host.className = "close-icon-host persistent";
      host.append(button);
      attachToDOM(host);
      try {
        const transitions = () => host.getAnimations({ subtree: true });
        for (const animation of transitions()) animation.finish();
        const painted = () =>
          button.offsetWidth > 0 &&
          getComputedStyle(button).visibility === "visible" &&
          getComputedStyle(button).opacity === "1" &&
          getComputedStyle(host).opacity === "1";
        assert.ok(painted(), kind);
        host.classList.remove("persistent");
        if (kind === "button opacity") button.style.opacity = "0";
        if (kind === "host opacity") host.style.opacity = "0";
        if (kind === "display") button.style.display = "none";
        if (kind === "hidden") button.hidden = true;
        if (kind === "visibility") {
          button.classList.add("is-hidden");
          button.style.visibility = "hidden";
        }
        const exit = transitions();
        if (reduced) {
          assert.equal(exit.length, 0, kind);
        } else {
          for (const animation of exit) {
            animation.pause();
            animation.currentTime = 40;
          }
          assert.ok(painted(), kind);
          const scale = new DOMMatrix(getComputedStyle(button, "::before").transform).a;
          assert.ok(scale > 0 && scale < 1, kind);
          if (!kind.endsWith("opacity"))
            assert.equal(getComputedStyle(button).interactivity, "inert");
          for (const animation of exit) animation.finish();
        }
        assert.equal(painted(), false, kind);
      } finally {
        host.remove();
      }
    }
  });

  it("gives shared dock close buttons the normal tab close surface and glyph size", async () => {
    await lumine.packages.activatePackage("one-theme");
    for (const mode of ["day", "night"]) {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      const fixture = document.createElement("div");
      fixture.style.fontSize = "12px";
      fixture.innerHTML =
        '<ul class="tab-bar"><li class="tab"><span class="close-icon"></span></li></ul><button class="dock-tab-close" type="button" aria-label="Close tab" style="font: inherit"><span class="close-icon"></span></button>';
      attachToDOM(fixture);
      try {
        const normal = fixture.querySelector(".tab .close-icon");
        const shared = fixture.querySelector(".dock-tab-close > .close-icon");
        for (const property of ["width", "height", "fontSize", "lineHeight", "borderRadius"]) {
          assert.equal(
            getComputedStyle(shared)[property],
            getComputedStyle(normal)[property],
            `${mode} ${property}`,
          );
        }
        assert.equal(getComputedStyle(shared).width, "18px");
        assert.equal(
          getComputedStyle(shared, "::before").fontSize,
          getComputedStyle(normal, "::before").fontSize,
        );
        assertClose(Number.parseFloat(getComputedStyle(shared, "::before").fontSize), 13.2, 1);
        assert.equal(
          getComputedStyle(shared).transitionProperty,
          getComputedStyle(normal).transitionProperty,
        );
      } finally {
        fixture.remove();
        await lumine.packages.deactivatePackage(`one-${mode}-ui`);
      }
    }
  });

  it("limits minimum-sized tabs more tightly inside docks", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");
    lumine.config.set("one-theme.tabSizing", "Minimum");

    const dock = document.createElement("lumine-dock");
    const tabBar = document.createElement("ul");
    tabBar.className = "tab-bar";
    const tab = document.createElement("li");
    tab.className = "tab";
    tab.style.fontSize = "10px";
    tabBar.appendChild(tab);
    dock.appendChild(tabBar);
    const workspace = lumine.views.getView(lumine.workspace);
    attachToDOM(workspace);
    workspace.appendChild(dock);

    assert.equal(getComputedStyle(tab).maxWidth, "140px");
    dock.remove();
  });

  it("takes semantic highlight foregrounds from the UI palette", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");

    const fixture = document.createElement("div");
    document.body.appendChild(fixture);
    const color = "rgb(1, 2, 3)";
    for (const kind of ["info", "warning", "error", "success"]) {
      fixture.style.setProperty(`--text-color-on-${kind}`, color);
      fixture.style.setProperty(`--background-color-${kind}`, "rgb(20, 40, 60)");
      const highlight = document.createElement("span");
      highlight.className = `highlight-${kind}`;
      fixture.appendChild(highlight);
      assert.equal(getComputedStyle(highlight).color, color);
      assert.equal(getComputedStyle(highlight).backgroundColor, "rgb(20, 40, 60)");
    }

    fixture.remove();
  });

  it("keeps semantic highlight foregrounds readable in both variants", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-ui", "one-night-ui"]) {
      await lumine.packages.activatePackage(themeName);
      const fixture = document.createElement("div");
      document.body.appendChild(fixture);

      for (const kind of ["info", "warning", "error", "success"]) {
        const highlight = document.createElement("span");
        highlight.className = `highlight-${kind}`;
        fixture.appendChild(highlight);
        const style = getComputedStyle(highlight);
        assert.ok(contrastRatio(style.color, style.backgroundColor) >= 4.5);
      }

      fixture.remove();
      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("keeps staged diff colors readable and distinct in both syntax variants", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);

      for (const kind of ["added", "modified", "removed"]) {
        const primary = colorOf(`--syntax-color-${kind}`);
        const staged = colorOf(`--syntax-color-${kind}-staged`);
        for (const background of [
          "--syntax-gutter-background-color",
          "--syntax-gutter-background-color-selected",
        ]) {
          assert.ok(
            contrastRatio(
              staged,
              colorOf(background),
              colorOf("--syntax-gutter-background-color"),
            ) >= 4.5,
          );
        }
        // Preserve a visible color difference while keeping staged text readable.
        const primaryChannels = rgbaOf(primary).slice(0, 3);
        const stagedChannels = rgbaOf(staged).slice(0, 3);
        const distance = Math.sqrt(
          primaryChannels.reduce(
            (sum, channel, index) => sum + (channel - stagedChannels[index]) ** 2,
            0,
          ),
        );
        assert.ok(distance >= 0.15);
      }

      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("uses original accent and tab roles while keeping diagnostic buttons readable", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-ui", "one-night-ui"]) {
      await lumine.packages.activatePackage(themeName);

      const primary = document.createElement("button");
      primary.className = "btn btn-primary";
      document.body.appendChild(primary);
      // Original One accents and muted tabs are verified against upstream in
      // original-palette.test.js. Keep their reference values when checking contrast.
      assert.equal(getComputedStyle(primary).color, colorOf("--accent-foreground-color"));
      assert.equal(getComputedStyle(primary).backgroundColor, colorOf("--accent-background-color"));
      primary.remove();

      for (const kind of ["info", "success", "warning", "error"]) {
        const button = document.createElement("button");
        button.className = `btn btn-${kind}`;
        document.body.appendChild(button);
        const foreground = getComputedStyle(button).color;
        const background = `--background-color-${kind}`;
        const hoverShift = themeName === "one-night-ui" && kind === "error" ? -3 : 5;

        for (const expression of [
          `hsl(from var(${background}) h s calc(l + 2))`,
          `hsl(from var(${background}) h s calc(l ${hoverShift < 0 ? "-" : "+"} ${Math.abs(
            hoverShift,
          )}))`,
        ]) {
          assert.ok(contrastRatio(foreground, resolvedColor(expression)) >= 4.5);
        }
        button.remove();
      }

      const tabBar = document.createElement("ul");
      tabBar.className = "tab-bar";
      const tab = document.createElement("li");
      tab.className = "tab";
      tabBar.appendChild(tab);
      document.body.appendChild(tabBar);
      const tabStyle = getComputedStyle(tab);
      assert.equal(tabStyle.color, colorOf("--tab-text-color"));
      tabBar.remove();

      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("uses the same selected-button palette inside and outside groups", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-ui", "one-night-ui"]) {
      await lumine.packages.activatePackage(themeName);

      for (const variant of ["default", "primary", "info", "success", "warning", "error"]) {
        const standalone = document.createElement("button");
        standalone.className = `btn btn-${variant} selected`;
        const group = document.createElement("div");
        group.className = "btn-group";
        const grouped = standalone.cloneNode();
        group.appendChild(grouped);
        document.body.append(standalone, group);

        const standaloneStyle = getComputedStyle(standalone);
        const groupedStyle = getComputedStyle(grouped);
        assert.equal(groupedStyle.color, standaloneStyle.color);
        assert.equal(groupedStyle.backgroundColor, standaloneStyle.backgroundColor);

        standalone.remove();
        group.remove();
      }

      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("inherits a dropdown caret's color from its context", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");

    const button = document.createElement("button");
    button.style.color = "rgb(1, 2, 3)";
    const caret = document.createElement("span");
    caret.className = "caret";
    button.appendChild(caret);
    document.body.appendChild(button);

    assert.equal(getComputedStyle(caret).borderTopColor, "rgb(1, 2, 3)");
    button.remove();
  });

  it("defines complete and symmetric git-status colors", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-ui", "one-night-ui"]) {
      await lumine.packages.activatePackage(themeName);
      assert.equal(colorOf("--text-color-conflicted"), colorOf("--text-color-removed"));
      assertClose(
        rgbaOf(colorOf("--tab-inactive-status-conflicted"))[3],
        rgbaOf(colorOf("--tab-inactive-status-added"))[3],
        2,
      );
      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("registers its light and dark themes as a pack", async () => {
    await lumine.packages.activatePackage("one-theme");

    const themePack = lumine.themes.getThemePacks().find(({ name }) => name === "One");

    assert.deepEqual(themePack.light, ["one-day-ui", "one-day-syntax"]);
    assert.deepEqual(themePack.dark, ["one-night-ui", "one-night-syntax"]);
  });

  it("keeps its package-specific config stylesheet out of the shared UI directory", async () => {
    await lumine.packages.activatePackage("one-theme");

    const uiPaths = lumine.packages.getLoadedPackage("one-day-ui").getStylesheetPaths();
    const configPath = uiPaths.find((stylePath) => path.basename(stylePath) === "config.css");

    assert.ok(configPath.includes(path.join("one-theme", "styles", "one-ui")));
  });

  it("loads the shared UI cascade as one stylesheet", async () => {
    await lumine.packages.activatePackage("one-theme");

    const sharedDir = path.join("one-theme", "styles", "ui") + path.sep;
    const sharedPaths = lumine.packages
      .getLoadedPackage("one-day-ui")
      .getStylesheetPaths()
      .filter((stylePath) => stylePath.includes(sharedDir));

    assert.deepEqual(
      sharedPaths.map((stylePath) => path.basename(stylePath)),
      ["main.css"],
    );
  });

  it("gives both syntax themes the same rule sheets", async () => {
    await lumine.packages.activatePackage("one-theme");

    const sharedDir = path.join("one-theme", "styles", "syntax") + path.sep;
    const rulesFor = (themeName) =>
      lumine.packages
        .getLoadedPackage(themeName)
        .getStylesheetPaths()
        .filter((stylePath) => stylePath.includes(sharedDir));

    const dayRules = rulesFor("one-day-syntax");

    assert.ok(dayRules.length > 1);
    assert.deepEqual(dayRules, rulesFor("one-night-syntax"));
    // Numbered, because the cascade depends on the order they load in: the
    // current scope vocabulary corrects the legacy one, not the other way round.
    assert.deepEqual(
      dayRules.map((stylePath) => path.basename(stylePath)),
      [...dayRules.map((stylePath) => path.basename(stylePath))].sort(),
    );
  });

  it("scopes the syntax rules to the editor without saying so in a file name", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-syntax");

    // A syntax theme's stylesheets get the lumine-text-editor context from the
    // theme's own type, so markdown-preview and anything else harvesting that
    // context still finds them. Nothing depends on the *.lumine-text-editor.css
    // spelling here, and no file uses it.
    const harvester = document.createElement("lumine-styles");
    harvester.initialize(lumine.styles);
    harvester.setAttribute("context", "lumine-text-editor");
    document.body.appendChild(harvester);
    const harvested = Array.from(harvester.childNodes)
      .map((styleElement) => styleElement.textContent)
      .join("\n");
    harvester.remove();

    assert.ok(harvested.includes(".syntax--keyword"));
    assert.ok(harvested.includes("--syntax-symbolic-color"));

    const names = lumine.packages
      .getLoadedPackage("one-day-syntax")
      .getStylesheetPaths()
      .map((stylePath) => path.basename(stylePath));
    assert.deepEqual(
      names.filter((name) => name.includes(".lumine-text-editor.")),
      [],
    );
  });

  it("keeps symbolic tokens monochrome by day and tinted by night", async () => {
    await lumine.packages.activatePackage("one-theme");

    await lumine.packages.activatePackage("one-day-syntax");
    const dayMono = colorOf("--mono-1");
    for (const classNames of SYMBOLIC_TOKENS) {
      assert.equal(colorOfToken(classNames), dayMono);
    }
    await lumine.packages.deactivatePackage("one-day-syntax");

    await lumine.packages.activatePackage("one-night-syntax");
    const nightAccent = colorOf("--hue-3");
    for (const classNames of SYMBOLIC_TOKENS) {
      assert.equal(colorOfToken(classNames), nightAccent);
    }
  });

  it("uses the shared operator and punctuation colors in TypeScript", async () => {
    await lumine.packages.activatePackage("one-theme");
    const language = document.createElement("span");
    document.body.appendChild(language);
    const operator = ["syntax--keyword", "syntax--operator"];
    const arrow = ["syntax--punctuation", "syntax--function", "syntax--arrow"];

    try {
      for (const theme of ["one-day-syntax", "one-night-syntax"]) {
        await lumine.packages.activatePackage(theme);
        language.className = "syntax--source syntax--ts";
        assert.equal(colorOfToken(operator, language), colorOf("--syntax-color-keyword"));
        assert.equal(colorOfToken(arrow, language), colorOf("--mono-1"));

        language.className = "syntax--source syntax--flow";
        assert.equal(colorOfToken(operator, language), colorOf("--hue-1"));
        await lumine.packages.deactivatePackage(theme);
      }
    } finally {
      language.remove();
    }
  });

  it("keeps semantic string and comment colors aligned with rendered tokens", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);
      assert.equal(colorOfToken(["syntax--string"]), colorOf("--syntax-color-string"));
      assert.equal(colorOfToken(["syntax--comment"]), colorOf("--syntax-color-comment"));
      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("preserves selected and diagnostic button foreground roles in panel headings", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-night-ui");
    const heading = document.createElement("div");
    heading.className = "panel-heading";
    document.body.appendChild(heading);
    try {
      for (const [className, variable] of [
        ["btn selected", "button-text-color-selected"],
        ["btn btn-primary", "accent-foreground-color"],
        ["btn btn-info", "text-color-on-info"],
        ["btn btn-success", "text-color-on-success"],
        ["btn btn-warning", "text-color-on-warning"],
        ["btn btn-error", "text-color-on-error"],
      ]) {
        heading.style.setProperty(`--${variable}`, "rgb(1, 2, 3)");
        const button = document.createElement("button");
        button.className = className;
        button.textContent = "Action";
        heading.appendChild(button);
        assert.equal(getComputedStyle(button).color, "rgb(1, 2, 3)", className);
        button.focus();
        assert.equal(getComputedStyle(button).color, "rgb(1, 2, 3)", `${className}:focus`);
        button.remove();
        heading.style.removeProperty(`--${variable}`);
      }
    } finally {
      heading.remove();
    }
  });

  it("uses the public gutter surface and active-line color pairs", async () => {
    await lumine.packages.activatePackage("one-theme");
    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);
      const editor = await lumine.workspace.open();
      editor.setText("first\nsecond");
      const view = lumine.views.getView(editor);
      attachToDOM(lumine.views.getView(lumine.workspace));
      const properties = {
        "syntax-gutter-background-color": "rgb(11, 22, 33)",
        "syntax-gutter-background-color-selected": "rgb(22, 33, 44)",
        "syntax-gutter-text-color-selected": "rgb(33, 44, 55)",
      };
      for (const [name, value] of Object.entries(properties))
        view.style.setProperty(`--${name}`, value);
      try {
        await waitForFrames(() => view.querySelector(".active-line-number"));
        assert.equal(
          getComputedStyle(view.querySelector(".gutter")).backgroundColor,
          "rgb(11, 22, 33)",
        );
        const active = getComputedStyle(view.querySelector(".active-line-number"));
        assert.equal(active.backgroundColor, "rgb(22, 33, 44)");
        assert.equal(active.color, "rgb(33, 44, 55)");
      } finally {
        editor.destroy();
        await lumine.packages.deactivatePackage(themeName);
      }
    }
  });

  it("applies public syntax role overrides to both scope vocabularies", async () => {
    await lumine.packages.activatePackage("one-theme");
    const roles = [
      ["keyword", ["keyword", "control"]],
      ["function", ["entity", "function"]],
      ["function", ["entity", "name", "function"]],
      ["method", ["entity", "function", "method"]],
      ["method", ["entity", "name", "function", "method"]],
      ["class", ["entity", "type", "class"]],
      ["class", ["entity", "name", "class"]],
      ["variable", ["variable"]],
      ["variable", ["entity", "variable"]],
      ["property", ["property"]],
      ["property", ["entity", "property"]],
      ["value", ["value"]],
      ["value", ["entity", "value"]],
      ["constant", ["constant", "numeric"]],
      ["tag", ["entity", "tag"]],
      ["tag", ["entity", "name", "tag"]],
      ["attribute", ["entity", "attribute"]],
      ["attribute", ["entity", "other", "attribute-name"]],
      ["import", ["keyword", "control", "import"]],
      ["string", ["string"]],
      ["comment", ["comment"]],
    ];

    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);
      const fixture = document.createElement("div");
      document.body.appendChild(fixture);
      try {
        for (const [role, scopes] of roles) {
          fixture.style.setProperty(`--syntax-color-${role}`, "rgb(1, 2, 3)");
          const token = document.createElement("span");
          token.className = scopes.map((scope) => `syntax--${scope}`).join(" ");
          fixture.appendChild(token);
          assert.equal(getComputedStyle(token).color, "rgb(1, 2, 3)", `${themeName}: ${scopes}`);
          token.remove();
          fixture.style.removeProperty(`--syntax-color-${role}`);
        }
      } finally {
        fixture.remove();
        await lumine.packages.deactivatePackage(themeName);
      }
    }
  });

  it("follows the active syntax palette for editor tabs and scrollbar tracks", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-night-ui");
    await lumine.packages.activatePackage("one-day-syntax");
    const tabBar = document.createElement("ul");
    tabBar.className = "tab-bar";
    const tab = document.createElement("li");
    tab.className = "tab active";
    tab.dataset.type = "TextEditor";
    tabBar.appendChild(tab);
    document.body.appendChild(tabBar);
    try {
      assert.equal(getComputedStyle(tab).backgroundColor, colorOf("--syntax-background-color"));
      assert.equal(
        colorOf("--scrollbar-background-color-editor"),
        colorOf("--syntax-background-color"),
      );
    } finally {
      tabBar.remove();
    }
  });

  it("keeps semantic status text independent of accent overrides", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-night-ui");
    const before = colorOf("--text-color-on-info");
    root.style.setProperty("--accent-indicator-color", "#000000");
    root.style.setProperty("--accent-indicator-text-color", "#ffffff");
    try {
      assert.equal(colorOf("--text-color-on-info"), before);
    } finally {
      root.style.removeProperty("--accent-indicator-color");
      root.style.removeProperty("--accent-indicator-text-color");
    }
  });

  it("distinguishes IPython magic commands and percent signs from Python directives", async () => {
    await lumine.packages.activatePackage("one-theme");

    const magicClasses = [
      "syntax--support",
      "syntax--function",
      "syntax--magic",
      "syntax--ipython",
    ];
    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);
      const magicColor = colorOf("--syntax-color-magic");
      assert.equal(colorOfToken(magicClasses), magicColor);
      assert.equal(
        colorOfToken([...magicClasses, "syntax--punctuation", "syntax--definition"]),
        magicColor,
      );
      for (const directiveClasses of [
        ["syntax--keyword", "syntax--control", "syntax--conditional", "syntax--if"],
        ["syntax--keyword", "syntax--control", "syntax--import"],
        ["syntax--storage", "syntax--type", "syntax--function"],
      ]) {
        assert.notEqual(colorOfToken([...directiveClasses, "syntax--python"]), magicColor);
      }
      assert.equal(
        colorOfToken(["syntax--support", "syntax--function", "syntax--magic", "syntax--python"]),
        colorOfToken(["syntax--support", "syntax--function", "syntax--python"]),
      );
      await lumine.packages.deactivatePackage(themeName);
    }
  });

  it("keeps illegal tokens readable over the editor and preserves inherited syntax text", async () => {
    await lumine.packages.activatePackage("one-theme");

    for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(themeName);
      const editor = document.createElement("lumine-text-editor");
      const token = document.createElement("span");
      token.className = "syntax--invalid syntax--illegal";
      editor.appendChild(token);
      document.body.appendChild(editor);
      try {
        const style = getComputedStyle(token);
        const editorStyle = getComputedStyle(editor);
        assert.equal(style.color, colorOf("--syntax-text-color"));
        assertClose(rgbaOf(style.backgroundColor)[3], 0.12, 2);
        // The error tint is translucent: measure the painted result over the
        // editor's syntax background rather than its opaque red components.
        assert.ok(
          contrastRatio(style.color, style.backgroundColor, editorStyle.backgroundColor) >= 4.5,
        );
        const parent = document.createElement("span");
        parent.className = "syntax--keyword syntax--control";
        editor.appendChild(parent);
        parent.appendChild(token);
        assert.equal(getComputedStyle(token).color, getComputedStyle(parent).color);
      } finally {
        editor.getModel().destroy();
        editor.remove();
        await lumine.packages.deactivatePackage(themeName);
      }
    }
  });

  it("fades only idle carets and shows them immediately when a blink is interrupted", async () => {
    await lumine.packages.activatePackage("one-theme");
    for (const theme of ["one-day-syntax", "one-night-syntax"]) {
      await lumine.packages.activatePackage(theme);
      const element = document.createElement("lumine-text-editor");
      element.style.cssText = "width:400px;height:120px";
      document.body.appendChild(element);
      const editor = element.getModel();
      try {
        element.setUpdatedSynchronously(true);
        element.focus();
        editor.setText("abc");
        editor.setCursorBufferPosition([0, 1]);
        const caret = element.querySelector(".cursor");
        assert.ok(caret?.getBoundingClientRect().height > 0);
        assert.equal(getComputedStyle(caret).opacity, "1");
        const cursors = caret.closest(".cursors");
        const transition = () =>
          caret.getAnimations().find((a) => a.transitionProperty === "opacity");
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        // Drive the CSS states directly so the theme also works with editors
        // that only publish blink-off and never opt into the transition.
        cursors.classList.add("is-blinking", "blink-off");
        if (reduced) {
          assert.equal(getComputedStyle(caret).opacity, "0");
          assert.equal(transition(), undefined);
        } else {
          const sampleFade = (animation, rising) => {
            assert.ok(animation);
            assert.equal(animation.effect.getTiming().duration, 200);
            animation.pause();
            for (const ms of [50, 100, 150]) {
              animation.currentTime = ms;
              const opacity = Number(getComputedStyle(caret).opacity);
              const progress = rising ? opacity : 1 - opacity;
              if (ms === 50) assert.ok(progress > 0 && progress < 0.25);
              if (ms === 100) assertClose(progress, 0.5, 2);
              if (ms === 150) assert.ok(progress > 0.75 && progress < 1);
            }
          };
          const fade = transition();
          sampleFade(fade, false);
          fade.finish();
          assert.equal(getComputedStyle(caret).opacity, "0");
          cursors.classList.remove("blink-off");
          sampleFade(transition(), true);
        }
        cursors.classList.remove("is-blinking", "blink-off");
        assert.equal(getComputedStyle(caret).opacity, "1");
        assert.equal(transition(), undefined);
      } finally {
        editor.destroy();
        element.remove();
        await lumine.packages.deactivatePackage(theme);
      }
    }
  });

  it("overlays the cursor tint without replacing decoration backgrounds", async () => {
    await lumine.packages.activatePackage("one-theme");
    const decorationStyles = lumine.styles.addStyleSheet(
      "lumine-text-editor .navigation-marker { background: rgb(12, 34, 56); }",
      { priority: 0 },
    );

    const cursorLineStyle = async (themeName) => {
      await lumine.packages.activatePackage(themeName);
      const editor = document.createElement("lumine-text-editor");
      const line = document.createElement("div");
      line.className = "line cursor-line navigation-marker";
      editor.appendChild(line);
      document.body.appendChild(editor);
      const style = getComputedStyle(line);
      const result = {
        backgroundColor: style.backgroundColor,
        boxShadow: style.boxShadow,
      };
      editor.remove();
      await lumine.packages.deactivatePackage(themeName);
      return result;
    };

    try {
      // The shadow is semi-transparent in both, so line decorations and highlight
      // layers remain visible underneath it. A relative color computes to
      // color(srgb r g b / a) rather than rgba().
      for (const themeName of ["one-day-syntax", "one-night-syntax"]) {
        const { backgroundColor, boxShadow } = await cursorLineStyle(themeName);
        const shadowColor = boxShadow.slice(0, boxShadow.indexOf(")") + 1);
        const alpha = /[,/]\s*([\d.]+)\s*\)$/.exec(shadowColor);
        assert.equal(backgroundColor, "rgb(12, 34, 56)");
        assert.notEqual(alpha, null);
        assert.ok(Number(alpha[1]) < 0.2);
      }
    } finally {
      decorationStyles.dispose();
    }
  });

  it("runs the modal-list scrollbar track the full height of the list", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");

    const modal = document.createElement("lumine-panel");
    modal.className = "modal";
    const selectList = document.createElement("div");
    selectList.className = "select-list";
    const list = document.createElement("ol");
    list.className = "list-group";
    list.style.cssText = "width:200px;height:100px;max-height:none;overflow:auto";
    for (let index = 0; index < 20; index++) {
      const item = document.createElement("li");
      item.textContent = `Entry ${index}`;
      item.style.height = "20px";
      list.appendChild(item);
    }
    selectList.appendChild(list);
    modal.appendChild(selectList);
    document.body.appendChild(modal);

    const controller = lumine.scrollbars.attach(list);
    try {
      controller.write(controller.read());
      const track = controller.vertical.element;
      const trackStyle = getComputedStyle(track);
      assert.equal(trackStyle.marginTop, "0px");
      assert.equal(trackStyle.marginBottom, "0px");
      assert.equal(trackStyle.borderRadius, "0px");
      assert.equal(track.getBoundingClientRect().height, list.clientHeight);
      const listStyle = getComputedStyle(list);
      assert.equal(
        list.offsetWidth - list.clientWidth,
        parseFloat(listStyle.borderLeftWidth) +
          parseFloat(listStyle.borderRightWidth) +
          lumine.scrollbars.getGeometry(list).verticalSize,
      );
      assert.equal(controller.geometry.layout, "gutter");
      assert.equal(controller.layer.classList.contains("is-persistent"), true);
    } finally {
      controller.dispose();
      modal.remove();
    }
  });

  // A tile is the element a bar stamps its own class on. `.inline-block` is a
  // layout utility packages also use *inside* a tile for a row of labels, so
  // styling that instead gives the nesting the tile's padding and a second
  // hover rectangle inset within the tile's own.
  it("styles a bar's tile and never a block nested inside one", async () => {
    await lumine.packages.activatePackage("one-theme");
    await lumine.packages.activatePackage("one-day-ui");

    const statusBar = document.createElement("div");
    statusBar.className = "status-bar";
    const panel = document.createElement("div");
    panel.className = "status-bar-left";
    const tile = document.createElement("div");
    tile.className = "status-bar-item";
    const nested = document.createElement("a");
    nested.className = "inline-block";
    tile.appendChild(nested);
    panel.appendChild(tile);
    statusBar.appendChild(panel);
    document.body.appendChild(statusBar);

    assert.equal(getComputedStyle(tile).paddingLeft, "9px");
    assert.equal(getComputedStyle(tile).paddingRight, "9px");
    assert.equal(getComputedStyle(nested).paddingLeft, "0px");
    assert.equal(getComputedStyle(nested).paddingRight, "0px");

    // The panel owns the space between tiles, so a tile carries no margin and
    // the utility's own is not wanted anywhere in a one-line strip.
    assert.equal(getComputedStyle(panel).gap, "0px");
    assert.equal(getComputedStyle(nested).marginRight, "0px");
    statusBar.remove();

    const titleBar = document.createElement("div");
    titleBar.className = "title-bar";
    const controlTiles = document.createElement("div");
    controlTiles.className = "control-tiles";
    const controlTile = document.createElement("button");
    controlTile.className = "title-bar-item";
    const controlNested = document.createElement("span");
    controlNested.className = "inline-block";
    controlTile.appendChild(controlNested);
    controlTiles.appendChild(controlTile);
    titleBar.appendChild(controlTiles);
    document.body.appendChild(titleBar);

    // The package supplies the control tile's box; the theme supplies its
    // colour. Pin the variable it reads rather than a palette value.
    titleBar.style.setProperty("--text-color-subtle", "rgb(1, 2, 3)");
    assert.equal(getComputedStyle(controlTile).color, "rgb(1, 2, 3)");
    titleBar.remove();
  });
});
