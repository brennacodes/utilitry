1. Treat the user-provided free text as the seed description of the blindspot.
2. Do not propose a name or Behavior from scratch; the user has already described the tendency.
3. Interview the user to expand the seed into every required field one at a time: name, Behavior, Signal, Mitigation, categories, tags, applies_when, user_intervention_required.
4. Enforce the language conventions on every field. Reject imperative names and imperative Behavior phrasings before accepting them.
5. For user_intervention_required: ask whether a consumer agent should surface this blindspot and get explicit direction before proceeding, or whether the mitigation can be applied silently. true means surface and ask, false means apply silently.
