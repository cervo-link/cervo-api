# Review evidence

## Read the change in context

Use the diff to locate the change, then read each affected hand-maintained source and test file in full at the reviewed revision. Read long files in chunks and deleted files at the base revision. For generated artifacts and lockfiles, inspect the diff and the inputs that produced it. Trace affected entry points through their callers, consumers, and tests. Check sibling implementations that share the same assumption and record whether the fix applies there. Report any files or paths you could not verify.

## Regression evidence

- Reproduce the exact failure with valid inputs and the entry point where it occurs. Check the exact expected result and, where relevant, assert that the unwanted result or side effect is absent.
- Run the focused case with the features, dependencies, and fixtures it needs. Check that the intended case ran and record skips, deselection, setup failures, and excessive mocks that prevent it from testing the contract.
- For a bug fix, when feasible run the same test against pre-fix production code in a separate temporary checkout and verify it fails for the original bug, then run it on the reviewed revision. Transfer new tests and fixtures to the temporary checkout and remove it after the check. Record the command and outcome for each revision, or the reason the comparison could not be run.
