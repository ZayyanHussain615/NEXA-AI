import type { Mode } from './helpers';

export interface DemoReply {
  text: string;
  searchNotice?: string;
}

/**
 * Generates clearly labelled local sample responses ONLY when all live AI
 * providers (Groq, Gemini, OpenRouter) are unavailable or unconfigured.
 * Never fabricates live web search results, URLs, or claims to be a live model.
 */
export function buildDemoResponse(prompt: string, mode: Mode, hasAttachments: boolean): DemoReply {
  const q = prompt.trim().toLowerCase();

  if (hasAttachments && !q.includes('python') && !q.includes('code')) {
    return {
      text: [
        '### Sample File Preview (Demo Mode)',
        '',
        'Your file was received and validated locally. Because live AI providers are currently unavailable, NEXUS AI cannot read or analyze the file contents right now.',
        '',
        'When a real provider (such as Gemini for images/PDFs, or Groq/OpenRouter for text and Word documents) is reachable, NEXUS AI will automatically summarize, extract key points, and answer questions directly from your upload.',
      ].join('\n'),
    };
  }

  // Greeting / Introduction
  if (
    /^(hi|hello|hey|greetings|good (morning|afternoon|evening))\b/.test(q) ||
    q.includes('introduce yourself') ||
    q.includes('who are you') ||
    q.includes('what can you do')
  ) {
    return {
      text: [
        'Hello! I am **NEXUS AI**, your personal AI workspace assistant.',
        '',
        'Here is how I can help you get things done:',
        '',
        '- **Answer & Explain**: Break down complex science, tech, business, and everyday topics in plain language.',
        '- **Research & Search**: Structure multi-source comparisons with verified citations whenever live search is connected.',
        '- **Coding & Debugging**: Write, explain, and debug code across Python, TypeScript, React, SQL, and more.',
        '- **Writing & Planning**: Draft emails, LinkedIn posts, reports, outlines, and daily schedules.',
        '- **Files & Voice**: Accept images, PDFs, Word documents, and text files alongside voice dictation and read-aloud.',
        '',
        'What would you like to work on first?',
      ].join('\n'),
    };
  }

  // Coding / Python example
  if (
    mode === 'coding' ||
    /\b(python|code|program|script|function|react|javascript|typescript|sql|debug)\b/.test(q)
  ) {
    if (q.includes('python') || mode === 'coding') {
      return {
        text: [
          'Here is a clean, beginner-friendly **Python** program that manages a small daily task list in the terminal:',
          '',
          '```python',
          'def show_tasks(tasks: list[str]) -> None:',
          '    if not tasks:',
          '        print("No tasks yet. Enjoy your day!")',
          '        return',
          '    print("\\nYour Tasks:")',
          '    for index, task in enumerate(tasks, start=1):',
          '        print(f"  {index}. {task}")',
          '',
          'def main() -> None:',
          '    tasks = ["Review morning notes", "Ship NEXUS AI demo"]',
          '    while True:',
          '        show_tasks(tasks)',
          '        action = input("\\nAdd a task (or type \'q\' to quit): ").strip()',
          '        if action.lower() == "q":',
          '            break',
          '        if action:',
          '            tasks.append(action)',
          '',
          'if __name__ == "__main__":',
          '    main()',
          '```',
          '',
          '### How it works',
          '- **`show_tasks`** loops cleanly with `enumerate(..., start=1)` to display numbered tasks.',
          '- **`main`** handles user input and stops gracefully when you enter `q`.',
          '- Type hints (`list[str] -> None`) make the code easier to read and maintain.',
        ].join('\n'),
      };
    }
    return {
      text: [
        '### Sample TypeScript Example',
        '',
        'Here is a concise helper that filters and sorts items cleanly:',
        '',
        '```typescript',
        'interface Task {',
        '  title: string;',
        '  priority: number;',
        '  done: boolean;',
        '}',
        '',
        'export function getOpenTasks(tasks: Task[]): Task[] {',
        '  return tasks',
        '    .filter((t) => !t.done)',
        '    .sort((a, b) => a.priority - b.priority);',
        '}',
        '```',
      ].join('\n'),
    };
  }

  // Educational / AI explanation
  if (
    mode === 'study' ||
    /\b(artificial intelligence|explain|what is ai|machine learning|quantum|photosynthesis)\b/.test(q)
  ) {
    return {
      text: [
        '### Artificial Intelligence, Explained Simply',
        '',
        '**Artificial Intelligence (AI)** is software designed to perform tasks that normally take human judgment—such as understanding language, recognizing images, answering questions, and spotting patterns in data.',
        '',
        'Think of it like teaching a student in three steps:',
        '',
        '1. **Examples (Training):** The system studies millions of text snippets, pictures, or numbers to learn common patterns.',
        '2. **Prediction (Reasoning):** When you ask a new question, it predicts the most useful, relevant answer based on what it learned.',
        '3. **Feedback (Refinement):** Human reviewers and testing help sharpen accuracy, safety, and clarity over time.',
        '',
        '| Type | What it does | Everyday Example |',
        '| --- | --- | --- |',
        '| **Language Models** | Understand and write text | Drafting emails or explaining concepts |',
        '| **Computer Vision** | Interpret images and video | Reading receipts or identifying objects |',
        '| **Speech Models** | Convert voice to text and back | Voice dictation and audio assistants |',
        '',
        '**Quick check:** Can you think of one everyday app you already use that relies on pattern recognition?',
      ].join('\n'),
    };
  }

  // Research / Search workflow sample (explicitly labelled sample data, zero fabricated URLs!)
  if (mode === 'research' || mode === 'search' || /\b(research|latest|news|compare|developments)\b/.test(q)) {
    return {
      text: [
        '### Sample Research Workflow *(Demo Data — Not Live Search)*',
        '',
        'This sample shows how **NEXUS AI Research Mode** organizes multi-source briefings when live search is active:',
        '',
        '#### Executive Summary',
        'Modern assistant workflows combine fast language models with live retrieval, structured reasoning, and transparent failover so users receive dependable, cited answers without vendor lock-in.',
        '',
        '#### Key Areas Compared *(Illustrative Sample Framework)*',
        '| Evaluation Area | Focus | What Live Research Checks |',
        '| --- | --- | --- |',
        '| **Accuracy & Citations** | Primary documentation | Publication date, source authority, direct quotes |',
        '| **Latency & Quota** | Free-tier resilience | Automatic provider failover and rate-limit cooldowns |',
        '| **Capabilities** | Multimodal support | Vision, PDF parsing, and tool calling compatibility |',
        '',
        '#### Conflicting Evidence & Limitations',
        '- No live web search results were fetched in this demonstration response.',
        '- Live citations and publication dates are intentionally omitted here rather than invented.',
        '',
        '#### Next Step',
        'Connect a live search key or retry when the active AI provider quota is available to run this query against current web sources.',
      ].join('\n'),
      searchNotice:
        'Demo Mode active: this is a sample research structure using illustrative data, not live web search results.',
    };
  }

  // Writing / Planning
  if (mode === 'writing' || /\b(plan my day|schedule|email|linkedin|post|write|draft)\b/.test(q)) {
    return {
      text: [
        '### Sample Focused Day Plan',
        '',
        'Here is a calm, realistic schedule built around deep work and clear energy blocks:',
        '',
        '- **09:00 – 11:00 · Deep Focus:** Tackle your single highest-impact task while attention is freshest.',
        '- **11:00 – 11:15 · Reset:** Step away from screens, hydrate, and stretch.',
        '- **11:15 – 12:30 · Collaboration & Messages:** Batch emails, reviews, and quick replies together.',
        '- **12:30 – 13:30 · Lunch Break:** Unplugged recharge before the afternoon.',
        '- **13:30 – 15:30 · Execution Block:** Finish secondary deliverables or coding tasks.',
        '- **15:30 – 16:00 · Wrap-Up:** Capture open items and pick tomorrow’s top priority.',
        '',
        'Tell me your actual meetings or deadlines when live AI is connected and I can tailor this hour by hour.',
      ].join('\n'),
    };
  }

  // Clean general sample response
  return {
    text: [
      'Thanks for your message!',
      '',
      'Right now, **all live AI providers are temporarily unavailable**, so NEXUS AI is responding from **local Demonstration Mode** instead of showing a blank screen.',
      '',
      'Try one of these sample showcase prompts during your recording:',
      '- *"Hi NEXUS AI, introduce yourself"*',
      '- *"Explain artificial intelligence in simple words"*',
      '- *"Write a simple Python program"*',
      '- *"Research the latest AI developments"* *(shows sample structured layout)*',
      '- *"Help me plan my day"*',
    ].join('\n'),
  };
}
