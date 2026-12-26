import Base
import ./net.bend as Net

def State() -> Type:
  Net.Words() & Net.Floats()

def total.add(x: Net.Words(), sum: F32, r: Net.Floats() & F32) -> Net.Words() & Net.Floats() & F32:
  (f, v) = r
  (x, (f, (sum + v : F32)))

def total.read(+by: U32, f: Net.Floats(), sum: F32, r: Net.Words() & U32) -> Net.Words() & Net.Floats() & F32:
  (x, i) = r
  total.add(x, sum, Array.get(F32, f, (i + by : U32)))

def total.step(+at: U32, +by: U32, r: Net.Words() & Net.Floats() & F32) -> Net.Words() & Net.Floats() & F32:
  (x, (f, sum)) = r
  total.read(by, f, sum, Array.get(U32, x, at))

def total(n: Nat, +at: U32, +by: U32, r: Net.Words() & Net.Floats() & F32) -> Net.Words() & Net.Floats() & F32:
  match n:
    case 0n:
      r
    case 1n+p:
      total(p, (at + 1 : U32), by, total.step(at, by, r))

def move.add(x: Net.Words(), +i: U32, +by: F32, r: Net.Floats() & F32) -> State():
  (f, spread) = r
  (x, Net.add_to(f, i, (by * spread : F32)))

def move.read(+size: U32, +by: F32, f: Net.Floats(), r: Net.Words() & U32) -> State():
  (x, +i) = r
  move.add(x, i, by, Array.get(F32, f, (i + size : U32)))

def move.step(+at: U32, +size: U32, +by: F32, r: State()) -> State():
  (x, f) = r
  move.read(size, by, f, Array.get(U32, x, at))

def move(n: Nat, +at: U32, +size: U32, +by: F32, r: State()) -> State():
  match n:
    case 0n:
      r
    case 1n+p:
      move(p, (at + 1 : U32), size, by, move.step(at, size, by, r))

def shift(result: F32, guess: F32, spread: F32, +noise: F32, held: F32) -> F32:
  ((result - guess - held * noise) / (spread + noise) : F32)

def row.held(+n: Nat, +at: U32, +size: U32, +slot: U32, x: Net.Words(), guess: F32, spread: F32, result: F32, noise: F32, r: Net.Floats() & F32) -> State():
  (f, +held) = r
  +by = shift(result, guess, spread, noise, held)
  move(n, at, size, by, (x, Array.set(F32, f, (slot + 2 : U32), (held + by : F32))))

def row.noise(+n: Nat, +at: U32, +size: U32, +slot: U32, x: Net.Words(), guess: F32, spread: F32, result: F32, r: Net.Floats() & F32) -> State():
  (f, noise) = r
  row.held(n, at, size, slot, x, guess, spread, result, noise, Array.get(F32, f, (slot + 2 : U32)))

def row.result(+n: Nat, +at: U32, +size: U32, +slot: U32, x: Net.Words(), guess: F32, spread: F32, r: Net.Floats() & F32) -> State():
  (f, result) = r
  row.noise(n, at, size, slot, x, guess, spread, result, Array.get(F32, f, (slot + 1 : U32)))

def row.spread(+n: Nat, +at: U32, +size: U32, +slot: U32, guess: F32, r: Net.Words() & Net.Floats() & F32) -> State():
  (x, (f, spread)) = r
  row.result(n, at, size, slot, x, guess, spread, Array.get(F32, f, slot))

def row.guess(+n: Nat, +at: U32, +size: U32, +slot: U32, r: Net.Words() & Net.Floats() & F32) -> State():
  (x, (f, guess)) = r
  row.spread(n, at, size, slot, guess, total(n, at, size, (x, (f, 0.0))))

def row(+n: Nat, +at: U32, +size: U32, +slot: U32, r: State()) -> State():
  (x, f) = r
  row.guess(n, at, size, slot, total(n, at, 0, (x, (f, 0.0))))

def Cursor() -> Type:
  State() & U32 & U32

def pass.count(+at: U32, +size: U32, +slot: U32, f: Net.Floats(), r: Net.Words() & U32) -> Cursor():
  (x, +count) = r
  (row(U32.to_nat(count), (at + 1 : U32), size, slot, (x, f)), ((at + 1 + count : U32), (slot + 3 : U32)))

def pass.read(+at: U32, +size: U32, +slot: U32, state: State()) -> Cursor():
  (x, f) = state
  pass.count(at, size, slot, f, Array.get(U32, x, at))

def pass.place(+size: U32, state: State(), places: U32 & U32) -> Cursor():
  (at, slot) = places
  pass.read(at, size, slot, state)

def pass.step(+size: U32, r: Cursor()) -> Cursor():
  (state, places) = r
  pass.place(size, state, places)

def pass(n: Nat, +size: U32, r: Cursor()) -> Cursor():
  match n:
    case 0n:
      r
    case 1n+p:
      pass(p, size, pass.step(size, r))

def finish(r: Cursor()) -> State():
  (state, ends) = r
  state

def passes(k: Nat, +rows: Nat, +size: U32, state: State()) -> State():
  match k:
    case 0n:
      state
    case 1n+q:
      passes(q, rows, size, finish(pass(rows, size, (state, (0, (size + size : U32))))))

def learn(rounds: U32, rows: U32, +size: U32, x: Net.Words(), f: Net.Floats()) -> State():
  passes(U32.to_nat(rounds), U32.to_nat(rows), size, (x, f))

def smaller(first: Bool, a: F32, b: F32) -> F32:
  match first:
    case True{}:
      a
    case False{}:
      b

def settle(same: Bool, first: Bool, a: F32, b: F32) -> F32:
  match same:
    case True{}:
      smaller(first, a, b)
    case False{}:
      0.0

def agree(+a: F32, +b: F32) -> F32:
  settle(F32.is_gt((a * b : F32), 0.0), F32.is_lt((a * a : F32), (b * b : F32)), a, b)
