import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile, rm, rename } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'

const exec = promisify(execFile)
const label = 'xin.minapp.skicli.autosync'
const timer = 'skicli-autosync.timer'
const service = 'skicli-autosync.service'

export interface Scheduler {
  enable(minutes: number): Promise<void>
  disable(): Promise<void>
  active(): Promise<boolean>
}

export interface SchedulePaths {
  home: string
  executable: string
  entry: string
  stateDir: string
}

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

function assertSafePath(value: string): void {
  // eslint-disable-next-line no-control-regex -- Scheduler arguments cannot contain control characters.
  if (/[\x00-\x1f\x7f]/.test(value)) throw new Error('Unsafe scheduler path')
}

/** ExecStart is not a shell command; escape unit specifiers and environment substitution. */
export function systemdArgument(value: string): string {
  assertSafePath(value)
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    .replace(/%/g, '%%').replace(/\$/g, '$$$$') + '"'
}

export function systemdUnits(paths: SchedulePaths, minutes: number): { service: string; timer: string } {
  const args = [paths.executable, paths.entry, 'autosync', 'run', '--scheduled'].map(systemdArgument)
  return {
    service: '[Unit]\nDescription=skicli skill autosync\n\n[Service]\nType=oneshot\n'
      + 'ExecStart=' + args.join(' ') + '\n'
      + 'Environment=' + systemdArgument('HOME=' + paths.home) + '\n'
      + 'TimeoutStartSec=10min\n',
    timer: '[Unit]\nDescription=Refresh subscribed skicli skills\n\n[Timer]\n'
      + 'OnActiveSec=' + minutes + 'min\nOnUnitInactiveSec=' + minutes + 'min\n'
      + 'AccuracySec=30s\nUnit=' + service + '\n\n[Install]\nWantedBy=timers.target\n'
  }
}

export function launchAgentPlist(paths: SchedulePaths, minutes: number): string {
  const args = [paths.executable, paths.entry, 'autosync', 'run', '--scheduled']
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
    + '<plist version="1.0"><dict><key>Label</key><string>' + label + '</string>'
    + '<key>ProgramArguments</key><array>' + args.map(arg => '<string>' + xml(arg) + '</string>').join('') + '</array>'
    + '<key>EnvironmentVariables</key><dict><key>HOME</key><string>' + xml(paths.home) + '</string></dict>'
    + '<key>StartInterval</key><integer>' + (minutes * 60) + '</integer>'
    + '<key>ProcessType</key><string>Background</string></dict></plist>\n'
}

/** Quote an argv element for Windows CommandLineToArgvW parsing. */
export function windowsArgument(value: string): string {
  assertSafePath(value)
  return '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, '$1$1') + '"'
}

export function windowsTaskXml(paths: SchedulePaths, minutes: number, sid: string, start: string): string {
  if (!/^S-\d+(?:-\d+)+$/.test(sid)) throw new Error('Cannot identify current Windows user')
  return '<?xml version="1.0" encoding="UTF-16"?>\r\n'
    + '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">'
    + '<RegistrationInfo><Description>Refresh subscribed skicli skills</Description></RegistrationInfo>'
    + '<Triggers><TimeTrigger><Repetition><Interval>PT' + minutes + 'M</Interval></Repetition>'
    + '<StartBoundary>' + xml(start) + '</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers>'
    + '<Principals><Principal id="Author"><UserId>' + sid + '</UserId><LogonType>InteractiveToken</LogonType>'
    + '<RunLevel>LeastPrivilege</RunLevel></Principal></Principals>'
    + '<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>'
    + '<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>'
    + '<StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT10M</ExecutionTimeLimit></Settings>'
    + '<Actions Context="Author"><Exec><Command>' + xml(paths.executable) + '</Command><Arguments>'
    + xml(windowsArgument(paths.entry) + ' autosync run --scheduled')
    + '</Arguments><WorkingDirectory>' + xml(paths.home) + '</WorkingDirectory></Exec></Actions></Task>'
}

async function command(file: string, args: string[]): Promise<string> {
  const result = await exec(file, args, { timeout: 30_000, windowsHide: true })
  return result.stdout
}

async function succeeds(file: string, args: string[]): Promise<boolean> {
  try { await command(file, args); return true }
  catch { return false }
}

async function replaceFile(path: string, content: string | Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, content, { flag: 'wx', mode: 0o600 })
    await rename(temp, path)
  } finally { await rm(temp, { force: true }) }
}

export function createScheduler(stateDir: string, platform = process.platform): Scheduler {
  const home = process.env.HOME || process.env.USERPROFILE || homedir()
  const entry = process.argv[1]
  if (!entry) throw new Error('Cannot locate installed skicli entry point')
  const paths = { home: resolve(home), executable: resolve(process.execPath), entry: resolve(entry), stateDir: resolve(stateDir) }
  if (platform === 'linux') {
    const dir = join(paths.home, '.config', 'systemd', 'user')
    return {
      async enable(minutes) {
        const units = systemdUnits(paths, minutes)
        await replaceFile(join(dir, service), units.service)
        await replaceFile(join(dir, timer), units.timer)
        await command('systemctl', ['--user', 'daemon-reload'])
        await command('systemctl', ['--user', 'enable', '--now', timer])
        await command('systemctl', ['--user', 'restart', timer])
      },
      async disable() {
        // Disable only our own timer. The caller has already persisted disabled state.
        if (await succeeds('systemctl', ['--user', 'is-enabled', '--quiet', timer])
          || await succeeds('systemctl', ['--user', 'is-active', '--quiet', timer])) {
          await command('systemctl', ['--user', 'disable', '--now', timer])
        }
      },
      active: () => succeeds('systemctl', ['--user', 'is-active', '--quiet', timer])
    }
  }
  if (platform === 'darwin') {
    const uid = process.getuid?.()
    if (uid === undefined) throw new Error('Cannot identify current macOS user')
    const domain = 'gui/' + uid
    const target = domain + '/' + label
    const file = join(paths.home, 'Library', 'LaunchAgents', label + '.plist')
    const active = () => succeeds('/bin/launchctl', ['print', target])
    return {
      active,
      async enable(minutes) {
        if (await active()) await command('/bin/launchctl', ['bootout', target])
        await replaceFile(file, launchAgentPlist(paths, minutes))
        await command('/bin/launchctl', ['bootstrap', domain, file])
        await command('/bin/launchctl', ['enable', target])
      },
      async disable() {
        if (await active()) await command('/bin/launchctl', ['bootout', target])
        await rm(file, { force: true })
      }
    }
  }
  if (platform === 'win32') {
    const name = 'skicli-autosync-' + createHash('sha256').update(paths.home.toLowerCase()).digest('hex').slice(0, 12)
    const file = join(paths.stateDir, 'task.xml')
    const active = () => succeeds('schtasks.exe', ['/Query', '/TN', name])
    return {
      active,
      async enable(minutes) {
        const identity = await command('whoami.exe', ['/user', '/fo', 'csv', '/nh'])
        const sid = identity.match(/S-\d+(?:-\d+)+/)?.[0]
        if (!sid) throw new Error('Cannot identify current Windows user')
        const start = new Date(Date.now() + minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
        const task = windowsTaskXml(paths, minutes, sid, start)
        await replaceFile(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(task, 'utf16le')]))
        await command('schtasks.exe', ['/Create', '/TN', name, '/XML', file, '/F'])
      },
      async disable() {
        if (await active()) await command('schtasks.exe', ['/Delete', '/TN', name, '/F'])
        await rm(file, { force: true })
      }
    }
  }
  throw new Error('Automatic scheduling supports Linux, macOS and Windows only')
}
