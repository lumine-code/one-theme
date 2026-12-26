const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
describe("loading spinners", () => {
  for (const theme of ["one-day-ui", "one-night-ui"]) {
    it(`keeps animated rings inside every spinner size in ${theme}`, async () => {
      await lumine.packages.activatePackage("one-theme");
      await lumine.packages.activatePackage(theme);
      const fixture = document.createElement("div");
      document.body.appendChild(fixture);
      try {
        for (const [size, pixels] of [
          ["tiny", 16],
          ["small", 32],
          ["medium", 48],
          ["large", 64],
        ]) {
          // An exact-size scroll container catches transform overflow even
          // when surrounding content would otherwise hide the scrollbar.
          fixture.style.cssText = `position:fixed;top:0;left:0;width:${pixels}px;height:${pixels}px;overflow:auto`;
          const spinner = document.createElement("span");
          spinner.className = `loading-spinner-${size}`;
          fixture.replaceChildren(spinner);
          const bounds = spinner.getBoundingClientRect().toJSON();
          assert.equal(bounds.width, pixels);
          assert.equal(bounds.height, pixels);
          // The host also animates its initial visibility in core.
          const animations = spinner
            .getAnimations({ subtree: true })
            .filter((animation) => animation.animationName === "spinner-animation");
          const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
          assert.equal(animations.length, reducedMotion ? 0 : 2);
          assert.ok(parseFloat(getComputedStyle(spinner, "::before").borderTopWidth) > 0);
          for (const animation of animations) animation.pause();

          for (let time = 0; time <= 1200; time += 75) {
            for (const animation of animations) animation.currentTime = time;
            assert.equal(fixture.scrollWidth, pixels);
            assert.equal(fixture.scrollHeight, pixels);
            assert.equal(fixture.clientWidth, pixels);
            assert.equal(fixture.clientHeight, pixels);
            assert.deepEqual(spinner.getBoundingClientRect().toJSON(), bounds);
          }
        }
      } finally {
        fixture.remove();
        await lumine.packages.deactivatePackage(theme);
        await lumine.packages.deactivatePackage("one-theme");
      }
    });
  }
});
