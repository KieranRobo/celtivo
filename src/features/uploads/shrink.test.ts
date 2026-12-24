import { expect, it } from "vitest";

import { fitWithin } from "./shrink";

it("shrinks the long edge to the limit and never enlarges", () => {
  expect(fitWithin(4032, 3024, 2576)).toEqual({ width: 2576, height: 1932 });
  expect(fitWithin(1170, 2532, 2576)).toEqual({ width: 1170, height: 2532 });
  expect(fitWithin(3, 9000, 2576)).toEqual({ width: 1, height: 2576 });
});
