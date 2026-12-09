import { printResult } from '../shared/output'
import { EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'

export const commands = {
  help: {
    summary: 'Show available commands',
    usage: 'skicli help [command] [--json]',
    examples: ['skicli help', 'skicli help install', 'skicli help --json']
  },
  version: {
    summary: 'Show installed CLI version',
    usage: 'skicli version [--json]',
    examples: ['skicli version', 'skicli version --json', 'skicli --version', 'skicli -v']
  },
  login: {
    summary: 'Log in with OAuth Device Flow or an API token',
    usage: 'skicli login [--token <token>] [--no-open] [--registry <url>] [--json]',
    examples: [
      'skicli login --registry https://skillhub.example.com',
      'skicli login --registry https://skillhub.example.com --no-open',
      'skicli login --token sk_xxx'
    ]
  },
  logout: {
    summary: 'Remove local token',
    usage: 'skicli logout [--registry <url>] [--json]',
    examples: ['skicli logout']
  },
  whoami: {
    summary: 'Verify current token',
    usage: 'skicli whoami [--token <token>] [--registry <url>] [--json]',
    examples: ['skicli whoami', 'skicli whoami --json']
  },
  search: {
    summary: 'Search published skills',
    usage: 'skicli search [query] [--limit <n>] [--registry <url>] [--token <token>] [--json]',
    examples: ['skicli search', 'skicli search pdf', 'skicli search pdf --token sk_xxx']
  },
  install: {
    summary: 'Install a skill locally',
    usage: 'skicli install <coordinate> [--scope <user|project>] [--namespace <slug>] [--version <v>] [--agent <profile>] [--dir <path>] [--force] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skicli install pdf-parser',
      'skicli install team/my-skill',
      'skicli install @team/my-skill',
      'skicli install team--my-skill',
      'skicli install pdf-parser --scope user',
      'skicli install pdf-parser --scope project --agent codex'
    ]
  },
  repository: {
    summary: 'Install, check or upgrade GitHub repository skills on compatible registries',
    usage: 'skicli repository <install|check|upgrade> <repository-id> [--scope <user|project> (install only)] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--check (upgrade only)] [--json]',
    examples: [
      'skicli repository install 123456 --scope project --agent codex',
      'skicli repository install 123456 --dir ./skills --json',
      'skicli repository check 123456 --json',
      'skicli repository upgrade 123456 --agent codex --check'
    ]
  },
  suite: {
    summary: 'Manage Skill Suites on compatible registries',
    usage: 'skicli suite <install|check|upgrade|remove> <coordinate> [options]',
    examples: [
      'skicli suite install @global/marketing --scope user',
      'skicli suite check @global/marketing',
      'skicli suite upgrade @global/marketing --check',
      'skicli suite remove @global/marketing'
    ]
  },
  upgrade: {
    summary: 'Upgrade explicitly selected installed skills',
    usage: 'skicli upgrade <coordinate...> [--namespace <slug>] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--check] [--force] [--json]',
    examples: [
      'skicli upgrade @global/skillhub-cli',
      'skicli upgrade @team/code-review @team/java-guide --check --json',
      'skicli upgrade code-review --namespace team --agent codex'
    ]
  },
  autosync: {
    summary: 'Manage background updates for explicitly subscribed installed skills',
    usage: 'skicli autosync enable <@namespace/skill...> [--interval <minutes>] [--registry <url>] | skicli autosync <disable|status|run> [--json]',
    examples: ['skicli autosync enable @team/code-review --interval 15', 'skicli autosync status', 'skicli autosync run', 'skicli autosync disable']
  },
  outdated: {
    summary: 'List installed skills with newer registry versions (read-only)',
    usage: 'skicli outdated [--namespace <slug>] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skicli outdated',
      'skicli outdated --namespace team --agent codex',
      'skicli outdated --json'
    ]
  },
  sync: {
    summary: 'Synchronize and maintain namespace workspaces',
    usage: 'skicli sync pull --namespace <slug> [--skill <slug>] [options] | skicli sync <status|diff|push> --namespace <slug> [options]',
    examples: [
      'skicli sync pull --namespace team-a --skill code-review',
      'skicli sync status --namespace team-a --json',
      'skicli sync push --all --namespace team-a --submit-review'
    ]
  },
  list: {
    summary: 'List local installs',
    usage: 'skicli list [--agent <profile>] [--dir <path>] [--registry <url>] [--json]',
    examples: ['skicli list', 'skicli list --agent codex']
  },
  remove: {
    summary: 'Remove local or remote skill',
    usage: 'skicli remove <coordinate> [--agent <profile>] [--all] [--remote] [--hard] [--namespace <slug>] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skicli remove pdf-parser',
      'skicli remove team/my-skill',
      'skicli remove my-skill --namespace team',
      'skicli remove pdf-parser --remote --hard'
    ]
  },
  doctor: {
    summary: 'Maintain inventory, or run explicit read-only health diagnosis',
    usage: 'skicli doctor [--json] | skicli doctor --health [--offline] [--registry <url>] [--token <token>] [--json]',
    examples: ['skicli doctor', 'skicli doctor --json', 'skicli doctor --health', 'skicli doctor --health --offline --json']
  },
  eval: {
    summary: 'Pull, run, compare or upload Skill evaluations',
    usage: 'skicli eval <config|static|sandbox|pull|upload|init|run|compare> [options]',
    examples: [
      'skicli eval config --base-url https://gateway.example/v1 --model MODEL',
      'skicli eval static --skill-dir ./skill --trusted --out review.md',
      'skicli eval sandbox init',
      'skicli eval run --agent pi --sandbox docker --network eval-restricted --suite suite.json --baseline ./fixtures --skill-dir ./skill --trusted --out report.json',
      'skicli eval pull --coordinate @team/demo --version 1.0.0 --out suite.json',
      'skicli eval upload --coordinate @team/demo --version 1.0.0 --report report.json',
      'skicli eval init --suite suite.json --baseline ./baseline --with-skill ./candidate --codex-home ./codex-home --model MODEL --judge openai:JUDGE --out promptfooconfig.json',
      'skicli eval run --suite suite.json --baseline ./baseline --with-skill ./candidate --codex-home ./codex-home --model MODEL --judge openai:JUDGE --repeat 3 --trusted --out report.json',
      'skicli eval compare --suite suite.json --results results.json --model MODEL --repeat 3 --out report.json'
    ]
  },
  publish: {
    summary: 'Publish a local skill package',
    usage: 'skicli publish <path> [--namespace <slug>] [--visibility <public|namespace-only|private>] [--dry-run] [--registry <url>] [--token <token>] [--json]',
    examples: ['skicli publish ./my-skill', 'skicli publish ./my-skill --namespace myspace']
  },
  update: {
    summary: 'Check or update CLI itself',
    usage: 'skicli update [--check] [--json]',
    examples: ['skicli update --check', 'skicli update']
  }
} as const

export function formatCommandList(): string {
  return Object.entries(commands).map(([name, detail]) => `${name.padEnd(10)} ${detail.summary}`).join('\n')
}

export async function helpCommand(args: string[]): Promise<string> {
  const json = args.includes('--json')
  const topic = args.find(arg => !arg.startsWith('--'))
  const detail = topic ? commands[topic as keyof typeof commands] : undefined
  if (topic && !detail) {
    throw new CliError(`unknown help topic: ${topic}`, EXIT.usage, {
      topic,
      next: 'run `skicli help` to list available commands'
    })
  }
  if (json) {
    if (topic && detail) {
      return printResult({ ok: true, command: topic, ...detail }, true)
    }
    return printResult({
      ok: true,
      commands: Object.entries(commands).map(([name, detail]) => ({ name, description: detail.summary }))
    }, true)
  }
  if (topic && detail) {
    return [
      `${topic} - ${detail.summary}`,
      `Usage: ${detail.usage}`,
      'Examples:',
      ...detail.examples.map(example => `  ${example}`)
    ].join('\n')
  }
  return formatCommandList()
}
