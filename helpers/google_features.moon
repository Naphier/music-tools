-- Release overrides accept 1 to enable and 0 to disable. An unset or blank
-- setting uses the stage default, and unexpected values stay disabled.
enabled = (name, stage) ->
  value = os.getenv name
  return stage == "dev" if not value or value == ""
  value == "1"

{:enabled}
