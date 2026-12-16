# Using Claude Agents Effectively - Trizel AI Development Guide

## What Are Claude Agents?

Claude Agents are autonomous AI assistants that can perform multi-step tasks independently. They're particularly powerful for:
- **Search tasks** across large codebases
- **Research** requiring multiple file reads
- **Complex investigations** with uncertain paths
- **Parallel operations** on multiple files

## When to Use Agents vs Direct Tools

### Use Agents When:
1. **Searching for patterns or keywords** across the codebase
   - "Find all places where transport_mode is used"
   - "Which files handle rate card approval?"
   - "Where is the email notification system implemented?"

2. **Investigating bugs with uncertain causes**
   - "Why is transport mode not saving?"
   - "Find why lane pairs are duplicating"

3. **Understanding system architecture**
   - "How does the vendor account system work?"
   - "Explain the rate card approval workflow"

4. **Performing parallel searches**
   - "Find all SQL migrations related to rate cards AND all components that display them"

### Use Direct Tools When:
1. **You know the exact file path**
   - Use Read tool directly
   
2. **Making specific code changes**
   - Use Edit/MultiEdit tools
   
3. **Running specific commands**
   - Use Bash tool
   
4. **Simple, targeted operations**
   - Creating a single file
   - Reading a specific section

## Effective Agent Prompts

### Good Agent Prompts:

```
"Search for all occurrences of vendor_account_id in the codebase and explain how it's used differently from account_id"

"Find and analyze all rate card validation logic, including both frontend and backend validation"

"Investigate why the updateRateCard function might fail for vendor accounts by examining the function, its callers, and related RLS policies"
```

### Less Effective Prompts:

```
"Read rate-card-actions.ts" (Too specific - use Read tool)

"Fix the bug" (Too vague - be specific about what to investigate)

"Write code to handle X" (Agents research, they don't write code)
```

## Agent Strategies for Common Tasks

### 1. Bug Investigation Strategy
```
"Search for all files that reference [error message or problematic function]. Read the relevant sections and trace the execution flow. Look for any RLS policies or account filtering that might cause issues."
```

### 2. Feature Understanding Strategy
```
"Find all components, server actions, and database queries related to [feature name]. Create a summary of how data flows through the system for this feature."
```

### 3. Codebase Pattern Search
```
"Search for all instances of the pattern 'account_type === 'lsp'' and analyze how LSP accounts are handled differently from other account types throughout the codebase."
```

### 4. Migration Analysis
```
"Find all SQL migrations that modify the rate_cards table or related tables. Summarize the evolution of the schema and any potential conflicts."
```

## Maximizing Agent Performance

### 1. Launch Multiple Agents Concurrently
When you have independent research tasks, launch them together:

```
Agent 1: "Search for all rate card approval logic"
Agent 2: "Find all email notification implementations"
Agent 3: "Analyze the vendor account permission system"
```

### 2. Provide Context in Your Prompt
```
"The transport_mode_id field is not saving to the database when updating rate cards. Search for:
1. The updateRateCard function implementation
2. Any RLS policies on rate_cards table
3. Account filtering logic that might prevent updates
Focus on vendor account scenarios where account_id might differ from vendor_account_id."
```

### 3. Specify Expected Output
```
"Search for all rate card validation functions and create a summary table showing:
- Function name and location
- What it validates
- When it's called
- Any account-specific logic"
```

## Real-World Examples from Our Session

### Example 1: Debugging Transport Mode Issue
Instead of manually checking multiple files, we could have used:
```
"Search the codebase to understand why transport_mode_id might not be saving. Check:
1. The rate card update functions
2. Database schema for transport_mode_id column
3. Any filtering or RLS that might affect vendor accounts
4. Form submission logic for transport mode
Report back with specific file locations and potential causes."
```

### Example 2: Understanding Account Architecture
```
"Analyze how vendor rate cards use account_id vs vendor_account_id throughout the system. Find all queries, updates, and filters that handle these fields differently and explain the pattern."
```

## Time-Saving Tips

1. **Batch Related Searches**: Instead of asking about one function, ask about all related functions in one agent task

2. **Use Agents for Initial Investigation**: Let agents do the groundwork, then use direct tools for specific changes

3. **Combine Search and Analysis**: Don't just ask agents to find code - ask them to analyze and explain patterns

4. **Leverage Parallel Processing**: Agents can search multiple areas simultaneously, unlike sequential tool use

## Common Pitfalls to Avoid

1. **Don't use agents for simple file reads** - Direct tools are faster
2. **Don't ask agents to write code** - They're for research and analysis
3. **Don't give vague instructions** - Be specific about what to search for
4. **Don't forget to specify the output format** - Tell agents how to structure their findings

## Quick Reference: Agent vs Tools

| Task | Use Agent | Use Direct Tool |
|------|-----------|-----------------|
| Find all uses of a function | ✅ | ❌ |
| Read a specific file | ❌ | ✅ |
| Understand a complex flow | ✅ | ❌ |
| Edit a known file | ❌ | ✅ |
| Search for a pattern | ✅ | ❌ |
| Run a bash command | ❌ | ✅ |
| Investigate an error | ✅ | ❌ |
| Create a new file | ❌ | ✅ |

## Measuring Success

You'll know you're using agents effectively when:
- Your investigation time decreases significantly
- You discover connections you wouldn't have found manually
- Complex bugs are traced to root causes faster
- You understand system-wide patterns better

Remember: Agents are your research assistants. Use them to gather intelligence, then use direct tools to take action!