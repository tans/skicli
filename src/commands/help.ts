import { printResult } from '../shared/output'
import { EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'

export const commands = {
  help: {
    summary: 'Show available commands',
    usage: 'skillcli help [command] [--json]',
    examples: ['skillcli help', 'skillcli help install', 'skillcli help --json']
  },
  version: {
    summary: 'Show installed CLI version',
    usage: 'skillcli version [--json]',
    examples: ['skillcli version', 'skillcli version --json', 'skillhub --version', 'skillhub -v']
  },
  login: {
    summary: 'Log in with OAuth Device Flow or an API token',
    usage: 'skillcli login [--token <token>] [--no-open] [--registry <url>] [--json]',
    examples: [
      'skillcli login --registry https://skillhub.example.com',
      'skillcli login --registry https://skillhub.example.com --no-open',
      'skillcli login --token sk_xxx'
    ]
  },
  logout: {
    summary: 'Remove local token',
    usage: 'skillcli logout [--registry <url>] [--json]',
    examples: ['skillcli logout']
  },
  whoami: {
    summary: 'Verify current token',
    usage: 'skillcli whoami [--token <token>] [--registry <url>] [--json]',
    examples: ['skillcli whoami', 'skillcli whoami --json']
  },
  search: {
    summary: 'Search published skills',
    usage: 'skillcli search [query] [--limit <n>] [--registry <url>] [--token <token>] [--json]',
    examples: ['skillcli search', 'skillcli search pdf', 'skillcli search pdf --token sk_xxx']
  },
  install: {
    summary: 'Install a skill locally',
    usage: 'skillcli install <coordinate> [--scope <user|project>] [--namespace <slug>] [--version <v>] [--agent <profile>] [--dir <path>] [--force] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skillcli install pdf-parser',
      'skillcli install team/my-skill',
      'skillcli install @team/my-skill',
      'skillcli install team--my-skill',
      'skillcli install pdf-parser --scope user',
      'skillcli install pdf-parser --scope project --agent codex'
    ]
  },
  repository: {
    summary: 'Install, check or upgrade GitHub repository skills on compatible registries',
    usage: 'skillcli repository <install|check|upgrade> <repository-id> [--scope <user|project> (install only)] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--check (upgrade only)] [--json]',
    examples: [
      'skillcli repository install 123456 --scope project --agent codex',
      'skillcli repository install 123456 --dir ./skills --json',
      'skillcli repository check 123456 --json',
      'skillcli repository upgrade 123456 --agent codex --check'
    ]
  },
  suite: {
    summary: 'Manage Skill Suites on compatible registries',
    usage: 'skillcli suite <install|check|upgrade|remove> <coordinate> [options]',
    examples: [
      'skillcli suite install @global/marketing --scope user',
      'skillcli suite check @global/marketing',
      'skillcli suite upgrade @global/marketing --check',
      'skillcli suite remove @global/marketing'
    ]
  },
  upgrade: {
    summary: 'Upgrade explicitly selected installed skills',
    usage: 'skillcli upgrade <coordinate...> [--namespace <slug>] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--check] [--force] [--json]',
    examples: [
      'skillcli upgrade @global/skillhub-cli',
      'skillcli upgrade @team/code-review @team/java-guide --check --json',
      'skillcli upgrade code-review --namespace team --agent codex'
    ]
  },
  outdated: {
    summary: 'List installed skills with newer registry versions (read-only)',
    usage: 'skillcli outdated [--namespace <slug>] [--agent <profile>] [--dir <path>] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skillcli outdated',
      'skillcli outdated --namespace team --agent codex',
      'skillcli outdated --json'
    ]
  },
  sync: {
    summary: 'Synchronize and maintain namespace workspaces',
    usage: 'skillcli sync pull --namespace <slug> [--skill <slug>] [options] | skillcli sync <status|diff|push> --namespace <slug> [options]',
    examples: [
      'skillcli sync pull --namespace team-a --skill code-review',
      'skillcli sync status --namespace team-a --json',
      'skillcli sync push --all --namespace team-a --submit-review'
    ]
  },
  list: {
    summary: 'List local installs',
    usage: 'skillcli list [--agent <profile>] [--dir <path>] [--registry <url>] [--json]',
    examples: ['skillcli list', 'skillcli list --agent codex']
  },
  remove: {
    summary: 'Remove local or remote skill',
    usage: 'skillcli remove <coordinate> [--agent <profile>] [--all] [--remote] [--hard] [--namespace <slug>] [--registry <url>] [--token <token>] [--json]',
    examples: [
      'skillcli remove pdf-parser',
      'skillcli remove team/my-skill',
      'skillcli remove my-skill --namespace team',
      'skillcli remove pdf-parser --remote --hard'
    ]
  },
  doctor: {
    summary: 'Maintain inventory, or run explicit read-only health diagnosis',
    usage: 'skillcli doctor [--json] | skillcli doctor --health [--offline] [--registry <url>] [--token <token>] [--json]',
    examples: ['skillcli doctor', 'skillcli doctor --json', 'skillcli doctor --health', 'skillcli doctor --health --offline --json']
  },
  publish: {
    summary: 'Publish a local skill package',
    usage: 'skillcli publish <path> [--namespace <slug>] [--visibility <public|namespace-only|private>] [--dry-run] [--registry <url>] [--token <token>] [--json]',
    examples: ['skillcli publish ./my-skill', 'skillcli publish ./my-skill --namespace myspace']
  },
  update: {
    summary: 'Check or update CLI itself',
    usage: 'skillcli update [--check] [--json]',
    examples: ['skillcli update --check', 'skillcli update']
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
      next: 'run `skillcli help` to list available commands'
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
