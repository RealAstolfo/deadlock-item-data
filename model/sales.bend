import Base
import ./net.bend as Net

def State() -> Type:
  Net.Words() & Net.Floats()

def Sum() -> Type:
  Net.Words() & Net.Floats() & F32

def weigh.put(x: Net.Words(), +slot: U32, sum: F32, +power: F32, f: Net.Floats()) -> Sum():
  (x, (Array.set(F32, f, slot, power), (sum + power : F32)))

def weigh.pair(x: Net.Words(), +slot: U32, sum: F32, item: F32, r: Net.Floats() & F32) -> Sum():
  (f, pair) = r
  weigh.put(x, slot, sum, F32.exp((item + pair : F32)), f)

def weigh.item(x: Net.Words(), +pair: U32, +slot: U32, sum: F32, r: Net.Floats() & F32) -> Sum():
  (f, item) = r
  weigh.pair(x, slot, sum, item, Array.get(F32, f, pair))

def weigh.second(+item: U32, +slot: U32, f: Net.Floats(), sum: F32, r: Net.Words() & U32) -> Sum():
  (x, +pair) = r
  weigh.item(x, pair, slot, sum, Array.get(F32, f, item))

def weigh.first(+at: U32, +slot: U32, f: Net.Floats(), sum: F32, r: Net.Words() & U32) -> Sum():
  (x, +item) = r
  weigh.second(item, slot, f, sum, Array.get(U32, x, (at + 1 : U32)))

def weigh.step(+at: U32, +slot: U32, r: Sum()) -> Sum():
  (x, (f, sum)) = r
  weigh.first(at, slot, f, sum, Array.get(U32, x, at))

def weigh(n: Nat, +at: U32, +slot: U32, r: Sum()) -> Sum():
  match n:
    case 0n:
      r
    case 1n+p:
      weigh(p, (at + 2 : U32), (slot + 1 : U32), weigh.step(at, slot, r))

type Pace is Data:
  Pace{item: F32, pair: F32, decay: F32}

def nudge.set(+i: U32, +by: F32, +decay: F32, r: Net.Floats() & F32) -> Net.Floats():
  (f, old) = r
  Array.set(F32, f, i, (old * (1.0 - decay) + by : F32))

def nudge(f: Net.Floats(), +i: U32, +by: F32, +decay: F32) -> Net.Floats():
  nudge.set(i, by, decay, Array.get(F32, f, i))

def wanted(sold: Bool) -> F32:
  match sold:
    case True{}:
      1.0
    case False{}:
      0.0

def learn.both(x: Net.Words(), +item: U32, +pair: U32, +miss: F32, pace: Pace, f: Net.Floats()) -> State():
  match pace:
    case Pace{a, b, +decay}:
      (x, nudge(nudge(f, item, (miss * a : F32), decay), pair, (miss * b : F32), decay))

def learn.miss(x: Net.Words(), +item: U32, +pair: U32, +sold: Bool, +sum: F32, +pace: Pace, r: Net.Floats() & F32) -> State():
  (f, power) = r
  learn.both(x, item, pair, (wanted(sold) - power / sum : F32), pace, f)

def learn.second(+item: U32, +slot: U32, +sold: Bool, +sum: F32, +pace: Pace, f: Net.Floats(), r: Net.Words() & U32) -> State():
  (x, +pair) = r
  learn.miss(x, item, pair, sold, sum, pace, Array.get(F32, f, slot))

def learn.first(+at: U32, +slot: U32, +sold: Bool, +sum: F32, +pace: Pace, f: Net.Floats(), r: Net.Words() & U32) -> State():
  (x, +item) = r
  learn.second(item, slot, sold, sum, pace, f, Array.get(U32, x, (at + 1 : U32)))

def learn.step(+at: U32, +slot: U32, +sold: Bool, +sum: F32, +pace: Pace, r: State()) -> State():
  (x, f) = r
  learn.first(at, slot, sold, sum, pace, f, Array.get(U32, x, at))

def learn(n: Nat, +at: U32, +slot: U32, +target: U32, +sum: F32, +pace: Pace, r: State()) -> State():
  match n:
    case 0n:
      r
    case 1n+p:
      learn(p, (at + 2 : U32), (slot + 1 : U32), target, sum, pace, learn.step(at, slot, U32.is_eq(slot, target), sum, pace, r))

def swap.sum(+n: Nat, +at: U32, +slot: U32, +target: U32, +pace: Pace, x: Net.Words(), r: Net.Floats() & F32) -> State():
  (f, +sum) = r
  learn(n, at, slot, target, sum, pace, (x, f))

def swap.learn(+n: Nat, +at: U32, +slot: U32, +target: U32, +pace: Pace, r: Sum()) -> State():
  (x, rest) = r
  swap.sum(n, at, slot, target, pace, x, rest)

def Cursor() -> Type:
  State() & U32

def swap.end(+next: U32, state: State()) -> Cursor():
  (state, next)

def swap.target(+count: U32, +at: U32, +size: U32, +pace: Pace, f: Net.Floats(), r: Net.Words() & U32) -> Cursor():
  (x, +target) = r
  +n = U32.to_nat(count)
  swap.end((at + 2 + count + count : U32), swap.learn(n, (at + 2 : U32), size, (size + target : U32), pace, weigh(n, (at + 2 : U32), size, (x, (f, 0.0)))))

def swap.count(+at: U32, +size: U32, +pace: Pace, f: Net.Floats(), r: Net.Words() & U32) -> Cursor():
  (x, +count) = r
  swap.target(count, at, size, pace, f, Array.get(U32, x, (at + 1 : U32)))

def swap.read(+at: U32, +size: U32, +pace: Pace, state: State()) -> Cursor():
  (x, f) = state
  swap.count(at, size, pace, f, Array.get(U32, x, at))

def swap(+size: U32, +pace: Pace, r: Cursor()) -> Cursor():
  (state, at) = r
  swap.read(at, size, pace, state)

def pass(n: Nat, +size: U32, +pace: Pace, r: Cursor()) -> Cursor():
  match n:
    case 0n:
      r
    case 1n+p:
      pass(p, size, pace, swap(size, pace, r))

def finish(r: Cursor()) -> State():
  (state, end) = r
  state

def passes(k: Nat, +swaps: Nat, +size: U32, +pace: Pace, state: State()) -> State():
  match k:
    case 0n:
      state
    case 1n+q:
      passes(q, swaps, size, pace, finish(pass(swaps, size, pace, (state, 0))))

def study(rounds: U32, swaps: U32, +size: U32, item: F32, pair: F32, decay: F32, x: Net.Words(), f: Net.Floats()) -> State():
  passes(U32.to_nat(rounds), U32.to_nat(swaps), size, Pace{item, pair, decay}, (x, f))
