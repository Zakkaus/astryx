---
'@astryxdesign/core': patch
---

[feat] DateRangeInput: on a phone or a tablet, the range is picked in a bottom sheet of scrolling months. The new `presentation` prop selects the surface: `'adaptive-bottom-sheet'`, the default, opens the sheet under a coarse primary pointer and the popover otherwise; `'popover'` keeps the popover on every device, as before; `'bottom-sheet'` shows the sheet on every device. Under a coarse pointer the default moves from the popover to the sheet; pass `presentation="popover"` to keep the popover. In the sheet, the first tap marks a start and the second ends the range, which `onChange` reports then, and Apply closes the sheet. The sheet loads on the field's first intent, not with the page.

@imdreamrunner
