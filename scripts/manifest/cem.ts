/** The Custom Elements Manifest (schema 2.1.0) shapes the generator emits and every renderer reads. */
export interface CemType { text: string }
/**
 * The control range of a numeric attribute (custom field `x-talos-range`): a
 * bound is a number or the name of another attribute of the same element
 * (`warn` runs from the element's `min` to its `max`).
 */
export interface TalosRange { min: number | string; max: number | string; step: number }
export interface CemAttribute {
  name: string;
  type?: CemType;
  default?: string;
  "x-talos-range"?: TalosRange;
  description?: string;
  fieldName?: string;
  deprecated?: boolean | string;
}
export interface CemParameter { name: string; type?: CemType; optional?: boolean }
export interface CemMember {
  kind: "method" | "field";
  name: string;
  description?: string;
  type?: CemType;
  readonly?: boolean;
  parameters?: CemParameter[];
  return?: { type: CemType };
}
export interface CemEvent { name: string; type: CemType; description?: string }
export interface CemNamed { name: string; description?: string; default?: string }
export interface CemElement {
  kind: "class";
  customElement: true;
  name: string;
  tagName: string;
  summary: string;
  description: string;
  superclass: { name: string };
  attributes: CemAttribute[];
  members: CemMember[];
  events: CemEvent[];
  cssParts: CemNamed[];
  cssProperties: CemNamed[];
  slots: CemNamed[];
}
export interface CemModule {
  kind: "javascript-module";
  path: string;
  declarations: CemElement[];
  exports: Array<
    | { kind: "js"; name: string; declaration: { name: string; module: string } }
    | { kind: "custom-element-definition"; name: string; declaration: { name: string; module: string } }
  >;
}
export interface Cem { schemaVersion: string; readme: string; modules: CemModule[] }
