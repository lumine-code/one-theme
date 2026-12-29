const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

const packageRoot = path.resolve(__dirname, "../..");

function resolvedColor(container, value) {
  const probe = document.createElement("span");
  probe.style.color = value;
  container.appendChild(probe);
  const result = getComputedStyle(probe).color;
  probe.remove();
  return result;
}

describe("One pane item tab content connection", () => {
  let bars;

  beforeEach(async () => {
    bars = [];
    lumine.config.set("core.destroyEmptyPanes", false);
    attachToDOM(lumine.workspace.getElement());
    await lumine.packages.activatePackage(packageRoot);
  });

  afterEach(async () => {
    lumine.config.unset("one-theme.tabMarker");
    lumine.config.unset("one-theme.tabCloseButton");
    for (const bar of bars) bar.remove();
    for (const mode of ["day", "night"]) {
      await lumine.packages.deactivatePackage(`one-${mode}-ui`);
    }
    await lumine.packages.deactivatePackage("one-theme");
  });

  for (const mode of ["day", "night"]) {
    it(`distinguishes leading and trailing drop markers in both directions in ${mode}`, async (t) => {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      // Tabs supplies the two generated boxes. The theme owns their shape.
      const sheet = lumine.styles.addStyleSheet(
        '.tab-bar .placeholder::before, .tab-bar .placeholder::after { content: ""; position: absolute; }',
      );
      t.after(() => sheet.dispose());
      const pane = lumine.workspace.getCenter().getActivePane().getElement();
      const bar = document.createElement("ul");
      bar.className = "tab-bar";
      bar.innerHTML = '<li class="tab">Document</li><li class="placeholder"></li>';
      pane.prepend(bar);
      bars.push(bar);
      const marker = bar.lastElementChild;
      const arrow = () => getComputedStyle(marker, "::after");
      const accent = resolvedColor(bar, "var(--accent-indicator-color)");
      for (const direction of ["ltr", "rtl"]) {
        bar.style.direction = direction;
        marker.dataset.dropEdge = "before";
        assert.equal(arrow().content, '""');
        assert.notEqual(arrow().transform, "none");
        assert.equal(arrow().marginInlineStart, "-3px");
        marker.dataset.dropEdge = "after";
        assert.equal(arrow().transform, "none");
        assert.equal(arrow().marginInlineStart, "-10px");
        assert.equal(arrow().borderInlineEndColor, accent);
        assert.equal(arrow().borderInlineStartColor, "rgba(0, 0, 0, 0)");
        assert.equal(getComputedStyle(marker, "::before").marginInlineStart, "-2px");

        // Earlier tab bars exposed the edge through the marker's DOM order.
        delete marker.dataset.dropEdge;
        assert.equal(arrow().transform, "none");
        bar.prepend(marker);
        assert.notEqual(arrow().transform, "none");
        bar.append(marker);
      }
    });

    it(`updates the selected tab marker in place in ${mode}`, async () => {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      lumine.config.set("one-theme.tabCloseButton", "Left");
      const pane = lumine.workspace.getCenter().getActivePane().getElement();
      const bar = document.createElement("ul");
      bar.className = "tab-bar";
      bar.setAttribute("location", "center");
      bar.innerHTML = `
        <li class="tab active"><div class="title">Document</div><button class="close-icon"></button></li>
        <li class="tab"><div class="title">Other</div></li>
      `;
      pane.prepend(bar);
      bars.push(bar);
      const [tab, other] = bar.children;
      const marker = () => getComputedStyle(tab, "::before");
      const color = marker().backgroundColor;
      assert.equal(marker().content, '""');
      assert.equal(marker().left, "6px");
      assert.equal(marker().width, "2px");
      assert.equal(marker().height, "16px");
      assert.ok(parseFloat(getComputedStyle(tab.querySelector(".title")).marginLeft) > 8);
      assert.ok(parseFloat(getComputedStyle(tab.querySelector(".close-icon")).left) > 8);

      lumine.config.set("one-theme.tabMarker", "top");
      assert.equal(marker().top, "0px");
      assert.equal(marker().height, "2px");
      assert.equal(parseFloat(marker().width), tab.clientWidth + 1);

      lumine.config.set("one-theme.tabMarker", "short-top");
      assert.equal(marker().width, "40px");
      assert.equal(marker().height, "2px");
      assert.equal(marker().top, "0px");
      assert.equal(marker().marginLeft, marker().marginRight);

      lumine.config.set("one-theme.tabMarker", "left");
      assert.equal(marker().left, "-1px");
      assert.equal(marker().width, "2px");
      assert.equal(parseFloat(marker().height), tab.clientHeight);
      assert.equal(marker().backgroundColor, color);
      assert.equal(getComputedStyle(other, "::before").content, "none");

      lumine.config.unset("one-theme.tabMarker");
      tab.classList.remove("active");
      other.classList.add("active");
      assert.equal(marker().content, "none");
      assert.equal(getComputedStyle(other, "::before").left, "6px");
    });

    it(`closes only a standard tab whose active item root opts in in ${mode}`, async () => {
      await lumine.packages.activatePackage(`one-${mode}-ui`);
      for (const [location, container] of Object.entries({
        center: lumine.workspace.getCenter(),
        left: lumine.workspace.getLeftDock(),
        right: lumine.workspace.getRightDock(),
        bottom: lumine.workspace.getBottomDock(),
      })) {
        const pane = container.getActivePane();
        const inactiveRoot = document.createElement("div");
        inactiveRoot.className = "tab-content-separated";
        inactiveRoot.canCopy = () => false;
        inactiveRoot.getAllowedLocations = () => [location];
        const activeRoot = document.createElement("div");
        activeRoot.canCopy = () => false;
        activeRoot.getAllowedLocations = () => [location];
        activeRoot.innerHTML = '<div class="tab-content-separated" data-active-pane-item></div>';
        pane.addItem(inactiveRoot);
        pane.addItem(activeRoot);
        pane.activateItem(activeRoot);
        assert.equal(activeRoot.hasAttribute("data-active-pane-item"), true);
        assert.equal(inactiveRoot.hasAttribute("data-active-pane-item"), false);
        const bar = document.createElement("ul");
        bar.className = "tab-bar";
        bar.setAttribute("location", location);
        pane.getElement().insertBefore(bar, pane.getElement().firstChild);
        bars.push(bar);

        try {
          for (const occupied of [false, true]) {
            bar.classList.toggle("is-fully-occupied", occupied);
            for (const activeIndex of [0, 1, 2, null]) {
              const count = activeIndex === null ? 1 : 3;
              bar.replaceChildren(
                ...Array.from({ length: count }, (_, index) => {
                  const tab = document.createElement("li");
                  tab.className = index === (activeIndex ?? 0) ? "tab active" : "tab";
                  tab.innerHTML = '<span class="title">Panel</span>';
                  return tab;
                }),
              );
              const activeTab = bar.querySelector(".tab.active");
              const inactiveEdges = () =>
                Array.from(
                  bar.querySelectorAll(".tab:not(.active)"),
                  (tab) => getComputedStyle(tab).boxShadow,
                );
              const inactive = inactiveEdges();
              const context = `${location}, occupied=${occupied}, tab=${activeIndex ?? "only"}`;
              const edge = () => getComputedStyle(activeTab).boxShadow;
              const closedEdge =
                `${resolvedColor(bar, "var(--tab-border-color)")} 0px -1px 0px 0px inset` +
                (activeTab === bar.lastElementChild
                  ? `, ${resolvedColor(bar, "var(--base-border-color)")} 1px 0px 0px 0px`
                  : "");
              const openEdge = edge();
              const geometry = () => {
                const style = getComputedStyle(activeTab);
                return [style.height, style.lineHeight, style.borderBottomWidth, style.marginTop];
              };
              const openGeometry = geometry();
              const marker = getComputedStyle(activeTab, "::before").backgroundColor;
              assert.notEqual(openEdge, closedEdge, context);

              activeRoot.classList.add("tab-content-separated");
              assert.equal(edge(), closedEdge, context);
              assert.deepEqual(inactiveEdges(), inactive, context);
              assert.deepEqual(geometry(), openGeometry, context);
              assert.equal(
                getComputedStyle(activeTab, "::before").backgroundColor,
                marker,
                context,
              );

              // Only an immediate active item root can opt in.
              activeRoot.removeAttribute("data-active-pane-item");
              assert.equal(edge(), openEdge, context);
              activeRoot.setAttribute("data-active-pane-item", "");
              assert.equal(edge(), closedEdge, context);
              activeRoot.classList.remove("tab-content-separated");
              assert.equal(edge(), openEdge, context);

              bar.classList.add("icons-only");
              const iconEdge = edge();
              activeRoot.classList.add("tab-content-separated");
              assert.equal(edge(), iconEdge, context);
              activeRoot.classList.remove("tab-content-separated");
              bar.classList.remove("icons-only");
            }
          }
        } finally {
          bar.remove();
          pane.removeItem(activeRoot);
          pane.removeItem(inactiveRoot);
        }
      }
    });
  }
});

it("keeps the active edge local to each pane even when panes are nested", () => {
  // Isolate the stylesheet so a synthetic nested pane needs no editor model.
  const frame = document.createElement("iframe");
  attachToDOM(frame);
  try {
    const doc = frame.contentDocument;
    const sheet = doc.createElement("style");
    sheet.textContent = fs.readFileSync(path.join(packageRoot, "styles/ui/main.css"), "utf8");
    doc.head.append(sheet);
    const pane = (parent, name) => {
      const element = doc.createElement("lumine-pane");
      element.innerHTML = `
        <div class="item-views"><section data-active-pane-item></section></div>
        <ul class="tab-bar">
          <li class="tab active" style="--tab-border-color: rgb(10, 20, 30)"></li>
          <li class="tab"></li>
        </ul>
      `;
      const tab = element.querySelector(".active");
      tab.textContent = name;
      parent.append(element);
      return {
        item: element.querySelector("section"),
        edge: () => doc.defaultView.getComputedStyle(tab).boxShadow,
      };
    };
    const outer = pane(doc.body, "Outer");
    const nested = pane(outer.item, "Nested");
    const sibling = pane(doc.body, "Sibling");
    const edges = () => [outer.edge(), nested.edge(), sibling.edge()];
    const closed = "rgb(10, 20, 30) 0px -1px 0px 0px inset";
    assert.deepEqual(edges(), ["none", "none", "none"]);
    outer.item.classList.add("tab-content-separated");
    assert.deepEqual(edges(), [closed, "none", "none"]);
    nested.item.classList.add("tab-content-separated");
    assert.deepEqual(edges(), [closed, closed, "none"]);
    outer.item.classList.remove("tab-content-separated");
    assert.deepEqual(edges(), ["none", closed, "none"]);
  } finally {
    frame.remove();
  }
});
