// src/domain/diet.ts
// The diet matrix. Note the two vocabularies:
//   user diet:  veg | jain | eggetarian | nonveg
//   dish type:  veg | egg  | nonveg      (dataset field `veg_type`)

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export interface DietFacts {
  vegType: VegType;
  jainFriendly: boolean;
}

export function isDietAllowed(diet: Diet, dish: DietFacts): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      // Jain needs BOTH: vegetarian AND flagged jain-friendly.
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}
