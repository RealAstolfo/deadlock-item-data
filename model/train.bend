import Base
import ./net.bend as Net

type Team is Type:
  One{x: Net.Words(), at: U32}
  Two{left: Team, right: Team}

type Turn is Type:
  Turn{team: Team, p: Net.Floats(), d: Net.Floats()}

def seat.if(at: U32, over: Bool) -> U32:
  match over:
    case True{}:
      2
    case False{}:
      at

def seat(+at: U32, r: Net.Words() & U32) -> Net.Words() & U32:
  (x, end) = r
  (x, seat.if(at, U32.is_ge(at, end)))

def next_base(base: U32, r: Net.Words() & U32) -> Net.Words() & U32:
  (x, count) = r
  (x, (base + Net.header() + U32.shr((count + 1 : U32)) : U32))

def keep_pass(p: Net.Floats(), s: Net.Floats(), d: Net.Floats(), r: Net.Words() & U32) -> Net.Pass & U32:
  (x, at) = r
  (Net.Pass{x, p, s, d}, at)

def place(+at: U32, pass: Net.Pass) -> Net.Pass & U32:
  match pass:
    case Net.Pass{x, p, s, d}:
      keep_pass(p, s, d, seat(at, Array.get(U32, x, 0)))

def advance(+base: U32, pass: Net.Pass) -> Net.Pass & U32:
  match pass:
    case Net.Pass{x, p, s, d}:
      keep_pass(p, s, d, next_base(base, Array.get(U32, x, base)))

def study.at(+rule: Net.Rule, r: Net.Pass & U32) -> Net.Pass & U32:
  (pass, +base) = r
  advance(base, Net.learn(pass, base, rule))

def study.step(+rule: Net.Rule, r: Net.Pass & U32) -> Net.Pass & U32:
  (pass, at) = r
  study.at(rule, place(at, pass))

def study(n: Nat, +rule: Net.Rule, r: Net.Pass & U32) -> Net.Pass & U32:
  match n:
    case 0n:
      r
    case 1n+q:
      study(q, rule, study.step(rule, r))

def turn.one(r: Net.Pass & U32) -> Turn:
  match r:
    case (Net.Pass{x, p, s, d}, at):
      Turn{One{x, at}, p, d}

def merge.put(+i: U32, r: Net.Floats() & Net.Floats()) -> Net.Floats() & Net.Floats():
  Net.axpy.step(1.0, i, i, r)

def merge(n: Nat, +i: U32, r: Net.Floats() & Net.Floats()) -> Net.Floats() & Net.Floats():
  match n:
    case 0n:
      r
    case 1n+q:
      merge(q, (i + 1 : U32), merge.put(i, r))

def kept(r: Net.Floats() & Net.Floats()) -> Net.Floats():
  (from, to) = r
  to

def turn.two(a: Turn, b: Turn) -> Turn:
  match a b:
    case Turn{left, p, d} Turn{right, q, e}:
      Turn{Two{left, right}, p, kept(merge(4n+Net.trained(), 0, (e, d)))}

def with_both(r: Net.Floats() & Net.Floats(), use: Net.Floats() -> Net.Floats() -> Turn) -> Turn:
  (a, b) = r
  use(a, b)

def round(team: Team, +n: Nat, +rule: Net.Rule, p: Net.Floats()) -> Turn:
  match team:
    case One{x, at}:
      turn.one(study(n, rule, (Net.Pass{x, p, [0.0 : F32^9n], [0.0 : F32^18n]}, at)))
    case Two{left, right}:
      with_both(Array.clone(F32, p), p1 => p2 => (
        a b = round(left, n, rule, p1) round(right, n, rule, p2)
        turn.two(a, b)))

type Stats is Data:
  Stats{count: F32, loss: F32, hits: F32, value: F32}

def stats.four(+count: F32, +loss: F32, +hits: F32, old: Stats, r: Net.Floats() & F32) -> Net.Floats() & Stats:
  match old:
    case Stats{c, l, h, v}:
      (d, value) = r
      (d, Stats{(c + count : F32), (l + loss : F32), (h + hits : F32), (v + value : F32)})

def stats.three(+count: F32, +loss: F32, old: Stats, r: Net.Floats() & F32) -> Net.Floats() & Stats:
  (d, hits) = r
  stats.four(count, loss, hits, old, Array.get(F32, d, (Net.stat_at() + 3 : U32)))

def stats.two(+count: F32, old: Stats, r: Net.Floats() & F32) -> Net.Floats() & Stats:
  (d, loss) = r
  stats.three(count, loss, old, Array.get(F32, d, (Net.stat_at() + 2 : U32)))

def stats.one(old: Stats, r: Net.Floats() & F32) -> Net.Floats() & Stats:
  (d, count) = r
  stats.two(count, old, Array.get(F32, d, (Net.stat_at() + 1 : U32)))

def stats(old: Stats, d: Net.Floats()) -> Net.Floats() & Stats:
  stats.one(old, Array.get(F32, d, Net.stat_at()))

type Work is Type:
  Work{team: Team, p: Net.Floats(), g: Net.Floats(), stats: Stats}

def step.end(team: Team, stats: Stats, r: Net.Floats() & Net.Floats() & Net.Floats()) -> Work:
  (p, (g, d)) = r
  Work{team, p, g, stats}

def step.rate(+rate: Net.Rate, team: Team, p: Net.Floats(), g: Net.Floats(), r: Net.Floats() & Stats) -> Work:
  (d, found) = r
  step.end(team, found, Net.adjust(Net.trained(), rate, 0, (p, (g, d))))

def step.turn(+rate: Net.Rate, g: Net.Floats(), old: Stats, turn: Turn) -> Work:
  match turn:
    case Turn{team, p, d}:
      step.rate(rate, team, p, g, stats(old, d))

def step(+n: Nat, +rule: Net.Rule, +rate: Net.Rate, work: Work) -> Work:
  match work:
    case Work{team, p, g, old}:
      step.turn(rate, g, old, round(team, n, rule, p))

def steps(k: Nat, +n: Nat, +rule: Net.Rule, +rate: Net.Rate, work: Work) -> Work:
  match k:
    case 0n:
      work
    case 1n+q:
      steps(q, n, rule, rate, step(n, rule, rate, work))

def noise(+seed: U32) -> U32:
  +a = U32.xor(seed, U32.shln(seed, 13n))
  +b = U32.xor(a, U32.shrn(a, 17n))
  U32.xor(b, U32.shln(b, 5n))

def small(seed: U32) -> F32:
  ((F32.from_nat(U32.to_nat(U32.and(seed, 65535))) / 65536.0 - 0.5) * 0.1 : F32)

def fresh(n: Nat, +i: U32, +seed: U32, p: Net.Floats()) -> Net.Floats():
  match n:
    case 0n:
      p
    case 1n+q:
      fresh(q, (i + 1 : U32), noise(seed), Array.set(F32, p, i, small(seed)))

def word(a: U32, b: U32, c: U32, d: U32) -> U32:
  U32.or(a, U32.or(U32.shln(b, 8n), U32.or(U32.shln(c, 16n), U32.shln(d, 24n))))

def put_words(bytes: List<&2, U32>, x: Net.Words(), +i: U32) -> Net.Words() & U32:
  match bytes:
    case Con{a, Con{b, Con{c, Con{d, rest}}}}:
      put_words(rest, Array.set(U32, x, i, word(a, b, c, d)), (i + 1 : U32))
    case _:
      (x, i)

def Bytes() -> Data:
  List<&2, U32>

def Got() -> Type:
  File & Result<&1, &1, U32 & String, Bytes()>

def Loaded() -> Type:
  Net.Words() & U32

def closed(r: Loaded(), file: File) -> IO(Loaded()):
  do IO<Loaded()>:
    File.close(file)
    return r

def put_more(bytes: Bytes(), r: Loaded()) -> Loaded():
  (x, +at) = r
  put_words(bytes, x, at)

def read_all(fuel: Nat, r: Loaded(), got: Got()) -> IO(Loaded()):
  match fuel:
    case 0n:
      IO.die(Loaded(), 1, "shard is too large")
    case 1n+q:
      match got:
        case (file, Fail{(code, message)}):
          IO.die(Loaded(), code, message)
        case (file, Done{Nil{}}):
          closed(r, file)
        case (file, Done{Con{h, t}}):
          do IO<Loaded()>:
            next : Got() <- File.read_bytes(file, 1048576)
            read_all(q, put_more(h <> t, r), next)

def empty(+depth: Nat) -> Net.Words():
  [0 : U32^depth]

def read_words(+path: String, +depth: Nat) -> IO(Loaded()):
  do IO<Loaded()>:
    file : File <- IO.try(File, File.open(path, "r"))
    got : Got() <- File.read_bytes(file, 1048576)
    read_all(4096n, (empty(depth), 0), got)

def shard_path(dir: String, n: Nat) -> String:
  dir ++ "/" ++ Nat.show(n) ++ ".bin"

def one_team(r: Loaded()) -> Team:
  (x, size) = r
  One{x, 2}

def read_team(+levels: Nat, +dir: String, +depth: Nat, +n: Nat) -> IO(Team):
  match levels:
    case 0n:
      do IO<Team>:
        r : Loaded() <- read_words(shard_path(dir, n), depth)
        return one_team(r)
    case 1n+q:
      do IO<Team>:
        left : Team <- read_team(q, dir, depth, Nat.add(n, n))
        right : Team <- read_team(q, dir, depth, 1n+Nat.add(n, n))
        return Two{left, right}

def byte(w: U32, k: Nat) -> U32:
  U32.and(U32.shrn(w, k), 255)

def bytes_of(+w: U32, rest: Bytes()) -> Bytes():
  byte(w, 0n) <> byte(w, 8n) <> byte(w, 16n) <> byte(w, 24n) <> rest

def dump.put(r: Net.Floats() & F32, rest: Bytes()) -> Net.Floats() & Bytes():
  (p, v) = r
  (p, bytes_of(F32.bits(v), rest))

def dump.step(+i: U32, r: Net.Floats() & Bytes()) -> Net.Floats() & Bytes():
  (p, rest) = r
  dump.put(Array.get(F32, p, i), rest)

def dump(+n: Nat, r: Net.Floats() & Bytes()) -> Net.Floats() & Bytes():
  match n:
    case 0n:
      r
    case 1n+q:
      dump(q, dump.step(U32.from_nat(q), r))

def written(r: File & Result<&1, &1, U32 & String, Unit>) -> IO(Unit):
  match r:
    case (file, Done{_}):
      File.close(file)
    case (file, Fail{(code, message)}):
      IO.die(Unit, code, message)

def save.bytes(+path: String, team: Team, g: Net.Floats(), r: Net.Floats() & Bytes()) -> IO(Work):
  match r:
    case (p, bytes):
      do IO<Work>:
        file : File <- IO.try(File, File.open(path, "w"))
        done : File & Result<&1, &1, U32 & String, Unit> <- File.write_bytes(file, bytes)
        written(done)
        return Work{team, p, g, Stats{0.0, 0.0, 0.0, 0.0}}

def mean(sum: F32, count: F32) -> String:
  F32.show((sum / count : F32))

def report(name: String, stats: Stats) -> String:
  match stats:
    case Stats{+count, loss, hits, value}:
      name ++ " samples " ++ F32.show(count) ++ " loss " ++ mean(loss, count) ++ " hits " ++ mean(hits, count) ++ " win_error " ++ mean(value, count)

def look.end(r: Net.Floats() & Stats, team: Team, p: Net.Floats(), g: Net.Floats()) -> Work:
  (d, stats) = r
  Work{team, p, g, stats}

def look.turn(g: Net.Floats(), old: Stats, turn: Turn) -> Work:
  match turn:
    case Turn{team, p, d}:
      look.end(stats(old, d), team, p, g)

def look(k: Nat, +n: Nat, +rule: Net.Rule, work: Work) -> Work:
  match k work:
    case 0n _:
      work
    case 1n+q Work{team, p, g, old}:
      look(q, n, rule, look.turn(g, old, round(team, n, rule, p)))

type Plan is Data:
  Plan{path: String, steps: Nat, looks: Nat, batch: Nat, rule: Net.Rule, rate: Net.Rate}

def clear() -> Stats:
  Stats{0.0, 0.0, 0.0, 0.0}

def told(work: Work) -> Work & Stats:
  match work:
    case Work{team, p, g, +stats}:
      (Work{team, p, g, clear()}, stats)

def announce(name: String, r: Work & Stats) -> IO(Work):
  match r:
    case (work, stats):
      do IO<Work>:
        IO.print(report(name, stats))
        return work

def swap(work: Work, other: Team) -> Work & Team:
  match work:
    case Work{team, p, g, stats}:
      (Work{other, p, g, stats}, team)

def keep(+path: String, work: Work) -> IO(Work):
  match work:
    case Work{team, p, g, stats}:
      save.bytes(path, team, g, dump(Net.trained(), (p, Nil{})))

def Both() -> Type:
  Work & Team

def tune(+path: String, +looks: Nat, +batch: Nat, +rule: Net.Rule, r: Both()) -> IO(Both()):
  (work, train) = r
  do IO<Both()>:
    seen : Work <- announce("tune", told(look(looks, batch, rule, work)))
    saved : Work <- keep(path, seen)
    return swap(saved, train)

def epoch(+path: String, plan: Plan, r: Both()) -> IO(Both()):
  match plan:
    case Plan{dir, count, +looks, +batch, +rule, +rate}:
      (work, tuning) = r
      do IO<Both()>:
        done : Work <- announce("train", told(steps(count, batch, rule, rate, work)))
        tune(path, looks, batch, rule, swap(done, tuning))

def path_of(plan: Plan) -> String:
  match plan:
    case Plan{path, count, looks, batch, rule, rate}:
      path

def epochs(k: Nat, +at: Nat, +plan: Plan, r: Both()) -> IO(Both()):
  match k:
    case 0n:
      IO.pure(Both(), r)
    case 1n+q:
      do IO<Both()>:
        next : Both() <- epoch(path_of(plan) ++ "." ++ Nat.show(at), plan, r)
        epochs(q, 1n+at, plan, next)

def start(train: Team, tuning: Team) -> Both():
  (Work{train, fresh(65536n, 0, 2463534242, [0.0 : F32^18n]), [0.0 : F32^18n], clear()}, tuning)

type Setup is Data:
  Setup{train: String, tune: String, out: String, levels: Nat, train_depth: Nat, tune_depth: Nat, batch: Nat, steps: Nat, looks: Nat, copies: Nat, wins: Nat, step: F32, temper: F32}

def tree(k: Nat) -> F32:
  match k:
    case 0n:
      1.0
    case 1n+q:
      (0.5 * tree(q) : F32)

def run(setup: Setup) -> IO(Unit):
  match setup:
    case Setup{train, tune, +out, +levels, train_depth, tune_depth, +batch, +count, +looks, +copies, wins, +rate, temper}:
      do IO<Unit>:
        a : Team <- read_team(levels, train, train_depth, 0n)
        b : Team <- read_team(levels, tune, tune_depth, 0n)
        +share : F32 = (tree(levels) / F32.from_nat(batch) : F32)
        r : Both() <- epochs(copies, 1n, Plan{out, count, looks, batch, Net.Rule{0.0, 1.0, 1.0}, Net.Rate{rate, 0.0, share}}, start(a, b))
        end : Both() <- epochs(wins, 1n+copies, Plan{out, count, looks, batch, Net.Rule{temper, 5.0, 1.0}, Net.Rate{rate, 0.0, share}}, r)
        IO.print("done")

def usage() -> IO(Unit):
  IO.die(Unit, 2, "expected `train tune out levels train_depth tune_depth batch steps looks copies wins rate temper`")

def number(m: Maybe<&2, U32>) -> Maybe<&2, Nat>:
  match m:
    case None{}:
      None{}
    case Some{n}:
      Some{U32.to_nat(n)}

def read_setup(args: List<String>) -> Maybe<&2, Setup>:
  match args:
    case Con{_, Con{train, Con{tune, Con{out, Con{a, Con{b, Con{c, Con{d, Con{e, Con{f, Con{g, Con{h, Con{i, Con{j, Nil{}}}}}}}}}}}}}}}:
      do Maybe<&2, Setup>:
        levels : Nat <- number(U32.read(a))
        train_depth : Nat <- number(U32.read(b))
        tune_depth : Nat <- number(U32.read(c))
        batch : Nat <- number(U32.read(d))
        count : Nat <- number(U32.read(e))
        looks : Nat <- number(U32.read(f))
        copies : Nat <- number(U32.read(g))
        wins : Nat <- number(U32.read(h))
        rate : F32 <- F32.read(i)
        temper : F32 <- F32.read(j)
        return Setup{train, tune, out, levels, train_depth, tune_depth, batch, count, looks, copies, wins, rate, temper}
    case _:
      None{}

def launch(setup: Maybe<&2, Setup>) -> IO(Unit):
  match setup:
    case None{}:
      usage()
    case Some{s}:
      run(s)

def main() -> IO(Unit):
  do IO<Unit>:
    args : List<String> <- IO.args()
    launch(read_setup(args))
