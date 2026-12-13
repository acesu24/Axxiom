# 0002 Preflight AGY before sending student text

Launch the official executable in a dedicated workspace and give it an explicit child environment. Require the CLI to confirm the expected workspace, tutor identity, review permission mode and empty runtime tool catalog before accepting its transport. CLI settings and the agent declaration add defense in depth. AXIOM has its own in-process MCP client and tool server for curriculum operations.

Use an explicit test-provider launch flag for deterministic desktop verification. Any default-provider error stays visible and cannot switch the session into the test provider.

[Provider research and probe results](../research/agy.md)
