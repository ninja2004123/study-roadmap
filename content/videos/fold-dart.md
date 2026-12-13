+++
title = "Fold a dart"
category = "walkthrough"
objectives = ["Fold a dart from one sheet", "Check that both halves match before you throw"]
+++
# Introduction
:: title
~ One sheet of paper, six folds, and no tape. By the end of this video you will have a dart, and you will know how to check it before you throw it.

# The folds
:: steps Six folds
1. Half the long way, crease, open
~ Fold the sheet in half the long way, press the crease, and open it again. That line is your guide.
2. Top corners to the middle
~ Bring the two top corners in, so that they meet at the middle line.
3. Slanted edges to the middle
~ Now fold the two new slanted edges in to the same line. The nose gets sharp.
4. Close the plane, folds inside
~ Fold the whole plane in half, with the folds on the inside.
5. Wings down to the bottom edge
~ Fold each wing down until its edge meets the bottom of the body.
6. Open into a shallow V
~ Then open the wings, so that they rise a little from the body.

# What the folds do
:: diagram One sheet becomes a dart
node sheet (0,0) Sheet | flat .blue
node nose (1,0) Nose | weight in front .amber
node wings (2,0) Wings | lift .green
node plane (3,0) Dart | ready .purple
edge sheet -> nose
edge nose -> wings
edge wings -> plane
~ {+sheet *sheet} You start with a flat sheet.
~ {+nose +sheet>nose *nose} The corner folds gather paper at the front, and that weight keeps it pointing forward.
~ {+wings +nose>wings *wings} The wing folds give it something to ride on,
~ {+plane +wings>plane *plane} and the result is a dart.

# Check it
:: compare Looks right | Needs fixing
< Wings are **level** with each other
~ Look at it from behind. Good wings are level with each other.
> One wing sits **lower**
~ If one wing sits lower, fold it again.
< The nose is one sharp point
~ A good nose is a single point.
> The nose has **two** tips
~ Two tips mean that the first folds did not meet in the middle.

# Summary
:: recap Remember
- Press every crease hard
~ So, press every crease hard.
- Keep both halves the same
~ Keep both halves the same.
- Look from behind before you throw
~ And look from behind before the first throw.
