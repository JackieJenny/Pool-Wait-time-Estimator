// Server-side only: importing this pulls the whole model file into the bundle.
// Client components must import from ./model or ./timeline instead.

import modelJson from "@/ml/model/model.json";
import { parseModel, type ModelFile } from "./model";

export function loadModel(): ModelFile | null {
  return parseModel(modelJson);
}
