#!/usr/bin/env python3
"""Recall Linux. Windows asks this runner to verify submitted Bash in WSL."""
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import resource
import shlex
import shutil
import stat
import subprocess
import sys
import tempfile
import uuid

BASE = Path.home() / ".local/share/recall-linux"
INSTALL = Path.home() / ".local/lib/recall-linux"
LESSONS = Path.home() / "recall-labs"
MAX_SOURCE = 24_000
MAX_PAYLOAD = 512_000
PROGRAMS = ('bash cat chmod cp curl cut date df du env find grep head id ip kill ls mkdir mv '
            'printf ps python3 readlink rm sed setpriv sh sort ss stat tail tee test timeout touch '
            'tr uniq wc which uname awk sleep mktemp rmdir chgrp getent ssh scp sshd ssh-keygen').split()
TOOLS = ("/usr/bin/unshare", "/usr/bin/setpriv", "/usr/bin/mount", "/usr/bin/ip", "/usr/bin/bash")
ENV = {"PATH": "/usr/bin", "HOME": "/work", "LANG": "C.UTF-8", "TERM": "xterm", "TMPDIR": "/tmp"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,63}\Z")


def lesson_id(value):
    if not ID.fullmatch(value):
        raise ValueError("Невідомий ID вправи.")
    return value


def atomic(path, data, mode=0o600):
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temporary = Path(tmp.name)
        try:
            os.fchmod(tmp.fileno(), mode)
            tmp.write(data)
            tmp.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def save_json(path, value):
    atomic(path, json.dumps(value, ensure_ascii=False).encode("utf-8"))


def bounded(path, cap):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
            raise ValueError("Очікується звичайний файл.")
        data = source.read(cap + 1)
    if len(data) > cap:
        raise ValueError("Файл перевищує допустимий розмір.")
    return data


def input_json():
    return json.loads(sys.stdin.buffer.read(MAX_PAYLOAD + 1))


def fixture_path(root, name):
    relative = Path(name)
    if relative.is_absolute() or not relative.parts or ".." in relative.parts:
        raise ValueError("Некоректний шлях навчального файлу.")
    target = root / relative
    for parent in [target, *target.parents]:
        if parent == root:
            break
        if parent.is_symlink():
            raise ValueError("Очікується файл без символічних посилань.")
    return target


def fixture_files(work, files):
    for name, spec in files.items():
        target = fixture_path(work, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(spec if isinstance(spec, str) else spec["text"], encoding="utf-8")
        target.chmod(int("644" if isinstance(spec, str) else spec.get("mode", "644"), 8))


def run_admin(*args):
    subprocess.run(args, check=True, env=ENV, stdout=subprocess.DEVNULL)


def readonly_bind(source, target):
    run_admin("/usr/bin/mount", "--bind", source, str(target))
    run_admin("/usr/bin/mount", "-o", "remount,bind,ro,nosuid,nodev", str(target))


def isolate(root, work, setup, source_args, interactive, after):
    # The input here is course-owned setup only. The learner's script is a
    # file in /work and is started after chroot and the capability drop.
    for name in ("usr/bin", "usr/lib", "work", "proc", "dev", "tmp", "etc"):
        (root / name).mkdir(parents=True)
    for name in ("bin", "sbin", "lib", "lib64"):
        (root / name).symlink_to("usr/bin" if name in ("bin", "sbin") else "usr/lib")
    for name in ("null", "zero", "urandom", "random"):
        (root / "dev" / name).touch()
    for name, destination in {"fd":"/proc/self/fd", "stdin":"/proc/self/fd/0",
                              "stdout":"/proc/self/fd/1", "stderr":"/proc/self/fd/2"}.items():
        (root / "dev" / name).symlink_to(destination)
    for name, value in {
        "passwd": "root:x:0:0:Recall:/work:/bin/bash\n",
        "group": "root:x:0:\n",
        "hosts": "127.0.0.1 localhost recall-lab\n",
        "nsswitch.conf": "hosts: files\n",
    }.items():
        (root / "etc" / name).write_text(value)
    run_admin("/usr/bin/mount", "--make-rprivate", "/")
    # WSL puts a Windows integration mount under /usr/lib. Bind /usr/bin
    # separately and copy only shared libraries used by the course tools.
    readonly_bind("/usr/bin", root / "usr/bin")
    libraries = set()
    for program in PROGRAMS:
        binary = Path("/usr/bin") / program
        if not binary.is_file():
            continue
        with binary.open("rb") as stream:
            if stream.read(4) != b"\x7fELF":
                continue
        deps = subprocess.run(["/usr/bin/ldd", str(binary)], capture_output=True,
                              text=True, env=ENV, timeout=3)
        for library in re.findall(r"(?:^|\s)(/(?:usr/)?lib(?:64)?/[^\s]+)", deps.stdout):
            libraries.add(Path(library))
    for library in libraries:
        if library.is_file():
            shutil.copy2(library, root / "usr/lib" / library.name)
    stdlib = Path(os.__file__).parent
    (root / "usr/lib" / stdlib.name).mkdir()
    readonly_bind(str(stdlib), root / "usr/lib" / stdlib.name)
    run_admin("/usr/bin/mount", "--bind", str(work), str(root / "work"))
    run_admin("/usr/bin/mount", "-o", "remount,bind,nosuid,nodev", str(root / "work"))
    for name in ("null", "zero", "urandom", "random"):
        run_admin("/usr/bin/mount", "--bind", "/dev/" + name, str(root / "dev" / name))
    run_admin("/usr/bin/mount", "-t", "proc", "-o", "nosuid,nodev,noexec", "proc", str(root / "proc"))
    run_admin("/usr/bin/ip", "link", "set", "lo", "up")
    os.chroot(root)
    os.chdir("/work")
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_NPROC, (256, 256))
    if not interactive:
        resource.setrlimit(resource.RLIMIT_CPU, (7, 7))
        resource.setrlimit(resource.RLIMIT_FSIZE, (1_048_576, 1_048_576))
        resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
    prelude = 'set -e\n' + setup + '\nset +e\n'
    if interactive:
        command = prelude + 'exec /usr/bin/bash --noprofile --norc -i'
    else:
        command = (prelude + '/usr/bin/bash --noprofile --norc /work/.recall-answer "$@"\n'
                   'answer_status=$?\n' + after + '\nexit "$answer_status"')
    args = ["/usr/bin/setpriv", "--no-new-privs", "--bounding-set=-all",
            "--inh-caps=-all", "--ambient-caps=-all", "/usr/bin/bash",
            "--noprofile", "--norc", "-c", command, "recall-lab", *source_args]
    os.execve(args[0], args, ENV)


def launch(root, work, case, interactive=False):
    if any(not Path(tool).is_file() for tool in TOOLS):
        raise RuntimeError("WSL потребує Bash, util-linux та iproute2 для ізоляції.")
    cmd = ["/usr/bin/unshare", "--user", "--map-root-user", "--mount", "--net", "--pid",
           "--fork", "--kill-child", sys.executable, "-I", str(Path(__file__).resolve()), "_isolate",
           str(root), str(work), case.get("setup", ""), json.dumps(case.get("args", [])),
           "yes" if interactive else "no", case.get("after", "")]
    if interactive:
        return subprocess.run(cmd, env=ENV, check=False).returncode
    with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
        try:
            proc = subprocess.run(cmd, env=ENV, timeout=12, stdout=stdout, stderr=stderr,
                                  stdin=subprocess.DEVNULL, check=False)
        except subprocess.TimeoutExpired:
            return None, "", "", "Перевищено 12 секунд виконання."
        stdout.seek(0)
        stderr.seek(0)
        return proc.returncode, stdout.read(24_000).decode(errors="replace"), stderr.read(24_000).decode(errors="replace"), ""


def result(name, expected, actual):
    return {"name": name, "expected": str(expected)[:800], "actual": str(actual)[:800],
            "passed": expected == actual}


def state_results(work, spec):
    rows = []
    for name, expectation in spec.items():
        try:
            target = fixture_path(work, name)
            exists = target.exists()
            if "absent" in expectation:
                rows.append(result(name, "відсутній", "наявний" if exists else "відсутній"))
            if "stdoutFile" in expectation:
                try:
                    actual = bounded(target, 24_000).decode(errors="replace").rstrip("\n")
                except (FileNotFoundError, ValueError, OSError):
                    actual = "(файл відсутній або недоступний)"
                rows.append(result(name, expectation["stdoutFile"], actual))
            if "mode" in expectation:
                actual = format(target.stat().st_mode & 0o777, "03o") if exists else "(відсутній)"
                rows.append(result(name + " · права", expectation["mode"], actual))
        except ValueError:
            rows.append(result(name, "звичайний файл у вправі", "символічне посилання"))
    return rows


def verify(source, cases, root=None):
    if not source.strip() or "\x00" in source or len(source.encode()) > MAX_SOURCE:
        raise ValueError("Додай Bash-рішення до 24 КБ.")
    if not 1 <= len(cases) <= 4:
        raise ValueError("Немає тестових даних.")
    rows = []
    for case in cases:
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            work = Path(tmp) / "work"
            box = Path(tmp) / "root"
            work.mkdir()
            box.mkdir()
            fixture_files(work, case["files"])
            atomic(work / ".recall-answer", source.encode())
            code, stdout, stderr, error = launch(box, work, case)
            if (code == 125 and "recall isolation:" in stderr) or stderr.startswith(("unshare:", "setpriv:")):
                raise RuntimeError("Не вдалося запустити ізоляцію WSL. " + stderr.strip()[-340:])
            name = case["name"]
            if error:
                rows.append(result(name, "завершення в межах 12 секунд", error))
                continue
            rows.append(result(name + " · код", case.get("exit", 0), code))
            if "stdout" in case:
                rows.append(result(name + " · вивід", case["stdout"], stdout.rstrip("\n")))
            if "stderr" in case:
                rows.append(result(name + " · stderr", case["stderr"], stderr.rstrip("\n")))
            rows.extend(state_results(work, case.get("state", {})))
    return {"passed": all(row["passed"] for row in rows), "checks": rows}


def install(payload):
    source = payload["runner"].encode()
    if INSTALL.is_symlink():
        raise ValueError("Каталог CLI має бути звичайною папкою.")
    atomic(INSTALL / "recall", source, 0o700)
    save_json(INSTALL / "public.json", payload["course"])
    return {"installed": True, "cli": str(INSTALL / "recall")}


def public_lab(value):
    key = lesson_id(value)
    courses = json.loads(bounded(INSTALL / "public.json", MAX_PAYLOAD))["lessons"]
    lesson = next((row for row in courses if row["id"] == key), None)
    if not lesson:
        raise ValueError("Невідома вправа. Онови курс у Recall.")
    return lesson


def show_result(outcome):
    for row in outcome["checks"]:
        print(("✓ " if row["passed"] else "✗ ") + row["name"])
        if not row["passed"]:
            print("  Очікували: " + row["expected"])
            print("  Отримали:  " + row["actual"])


def lab_path(key):
    if LESSONS.is_symlink():
        raise ValueError("Каталог recall-labs має бути звичайною папкою.")
    work = LESSONS / lesson_id(key)
    if work.is_symlink() or (work.exists() and not work.is_dir()):
        raise ValueError("Навчальний каталог має бути звичайною папкою.")
    return work


def prepare_workspace(key, files):
    work = lab_path(key)
    work.mkdir(parents=True, exist_ok=True)
    entries = {"solution.sh": {"text": "#!/usr/bin/env bash\n\n", "mode": "600"}, **files}
    for name, spec in entries.items():
        target = fixture_path(work, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            if not target.is_file():
                raise ValueError("Очікується навчальний файл: " + name)
            continue
        with tempfile.NamedTemporaryFile(dir=target.parent) as draft:
            draft.write((spec if isinstance(spec, str) else spec["text"]).encode("utf-8"))
            draft.flush()
            os.fchmod(draft.fileno(), int("644" if isinstance(spec, str) else spec.get("mode", "644"), 8))
            try:
                os.link(draft.name, target)
            except FileExistsError:
                if target.is_symlink() or not target.is_file():
                    raise ValueError("Очікується навчальний файл: " + name)
    return work


def prepare(payload):
    installation = install(payload)
    files = payload["files"]
    work = prepare_workspace(payload["id"], files)
    return {"folder": str(work), "files": list(files), "cli": installation["cli"],
            "user": pwd.getpwuid(os.getuid()).pw_name}


def cli_hint(action, key):
    return shlex.quote(str(INSTALL / "recall")) + " " + action + " " + key


def cli(action, key, *rest):
    lesson = public_lab(key)
    work = lab_path(key)
    solution = work / "solution.sh"
    if action == "start":
        print(prepare_workspace(key, lesson["visible"][0]["files"]))
        return 0
    if action == "lab":
        if not work.is_dir() or work.is_symlink():
            raise ValueError("Спочатку запусти " + cli_hint("start", key))
        with tempfile.TemporaryDirectory() as tmp:
            return launch(Path(tmp), work, lesson["visible"][0], interactive=True)
    checked = BASE / "checked" / (key + ".json")
    if action == "test":
        if len(rest)>1:
            raise ValueError("Передай одну команду в лапках або збережи solution.sh.")
        if rest and lesson["kind"] != "command":
            raise ValueError("Для цього уроку збережи рішення у solution.sh.")
        source = rest[0] if rest else bounded(solution, MAX_SOURCE).decode()
        checked.unlink(missing_ok=True)
        outcome = verify(source, lesson["visible"])
        show_result(outcome)
        if not outcome["passed"]:
            return 1
        save_json(checked, {"source": source, "inline": bool(rest), "revision": lesson["revision"]})
        print("Локальні тести пройшли. Тепер " + cli_hint("submit", key))
        return 0
    if action == "submit":
        if rest:
            raise ValueError("Подай рішення командою " + cli_hint("submit", key))
        draft = json.loads(bounded(checked, MAX_SOURCE * 5))
        if draft["revision"] != lesson["revision"]:
            raise ValueError("Тести оновились. Запусти " + cli_hint("test", key))
        if not draft["inline"] and draft["source"] != bounded(solution, MAX_SOURCE).decode():
            raise ValueError("Рішення змінилося. Запусти " + cli_hint("test", key))
        submission = {"id": key, "revision": lesson["revision"], "source": draft["source"],
                      "digest": hashlib.sha256(draft["source"].encode()).hexdigest(),
                      "submission": uuid.uuid4().hex}
        save_json(BASE / "outbox" / (key + ".json"), submission)
        print("Рішення в черзі. У Recall натисни «Забрати з WSL», щоб отримати остаточний результат.")
        return 0
    raise ValueError("Команди: recall start / lab / test / submit <ID>.")


def main():
    action, *args = sys.argv[1:]
    if action == "_isolate":
        root, work, setup, arguments, interactive, after = args
        isolate(Path(root), Path(work), setup, json.loads(arguments), interactive == "yes", after)
    elif action == "_install":
        print(json.dumps(install(input_json()), ensure_ascii=False))
    elif action == "_prepare":
        print(json.dumps(prepare(input_json()), ensure_ascii=False))
    elif action == "_solution":
        try:
            work = lab_path(args[0])
            answer = bounded(work / "solution.sh", MAX_SOURCE).decode("utf-8")
        except FileNotFoundError:
            raise ValueError("Спочатку підготуй навчальну папку та збережи команди у solution.sh.") from None
        if not any(line.strip() and not line.lstrip().startswith("#") for line in answer.splitlines()):
            raise ValueError("Запиши команди у solution.sh і збережи файл, тоді перевір його.")
        print(json.dumps(answer, ensure_ascii=False))
    elif action == "_verify":
        payload = input_json()
        print(json.dumps(verify(payload["source"], payload["cases"]), ensure_ascii=False))
    elif action == "_inbox":
        try:
            print(bounded(BASE / "outbox" / (lesson_id(args[0]) + ".json"), MAX_SOURCE * 6).decode())
        except FileNotFoundError:
            print("null")
    else:
        if not args:
            raise ValueError("Команди: recall start / lab / test / submit <ID>.")
        return cli(action, *args)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        if sys.argv[1:2] and sys.argv[1] == "_isolate":
            print("recall isolation: " + str(exc), file=sys.stderr)
            sys.exit(125)
        print(str(exc), file=sys.stderr)
        sys.exit(2)

