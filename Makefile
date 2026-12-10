# Mac/Linux developer commands. make.ps1 has the same targets for Windows.
# All logic lives in scripts/tasks.py so both files stay in step.

PY := uv run --no-project --python 3.12 python
TARGETS := setup reference demo-data corpus dev test e2e lint build demo clean

.PHONY: $(TARGETS)
$(TARGETS):
	@$(PY) scripts/tasks.py $@
