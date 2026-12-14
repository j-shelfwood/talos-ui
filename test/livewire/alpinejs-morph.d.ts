/** @alpinejs/morph ships no types: the plugin installs `morph` on the Alpine object it is given. */
declare module "@alpinejs/morph" {
  export default function morphPlugin(alpine: object): void;
}
