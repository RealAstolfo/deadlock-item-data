import Base

def Floats() -> Type:
  Array<F32>

def Words() -> Type:
  Array<U32>

def width() -> U32:
  64

def out_at() -> U32:
  65536

def bias_at() -> U32:
  77824

def value_slot() -> U32:
  160

def back_at() -> U32:
  64

def result_at() -> U32:
  128

def direct_at() -> U32:
  78016

def outputs() -> U32:
  161

def trained() -> Nat:
  242880n

def stat_at() -> U32:
  242880

def header() -> U32:
  8

def add_to.sum(+i: U32, v: F32, r: Floats() & F32) -> Floats():
  (a, old) = r
  Array.set(F32, a, i, (old + v : F32))

def add_to(a: Floats(), +i: U32, v: F32) -> Floats():
  add_to.sum(i, v, Array.get(F32, a, i))

def fill(n: Nat, a: Floats(), +i: U32, +v: F32) -> Floats():
  match n:
    case 0n:
      a
    case 1n+p:
      fill(p, Array.set(F32, a, i, v), (i + 1 : U32), v)

def axpy.put(+at: U32, +by: F32, to: Floats(), r: Floats() & F32) -> Floats() & Floats():
  (from, v) = r
  (from, add_to(to, at, (by * v : F32)))

def axpy.step(+by: F32, +i: U32, +at: U32, r: Floats() & Floats()) -> Floats() & Floats():
  (from, to) = r
  axpy.put(at, by, to, Array.get(F32, from, i))

def axpy(n: Nat, +by: F32, +i: U32, +at: U32, r: Floats() & Floats()) -> Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+p:
      axpy(p, by, (i + 1 : U32), (at + 1 : U32), axpy.step(by, i, at, r))

def dot.add(a: Floats(), sum: F32, x: F32, r: Floats() & F32) -> Floats() & Floats() & F32:
  (b, y) = r
  (a, (b, (sum + x * y : F32)))

def dot.read(b: Floats(), sum: F32, +j: U32, r: Floats() & F32) -> Floats() & Floats() & F32:
  (a, x) = r
  dot.add(a, sum, x, Array.get(F32, b, j))

def dot.step(+i: U32, +j: U32, r: Floats() & Floats() & F32) -> Floats() & Floats() & F32:
  (a, (b, sum)) = r
  dot.read(b, sum, j, Array.get(F32, a, i))

def dot(n: Nat, +i: U32, +j: U32, r: Floats() & Floats() & F32) -> Floats() & Floats() & F32:
  match n:
    case 0n:
      r
    case 1n+p:
      dot(p, (i + 1 : U32), (j + 1 : U32), dot.step(i, j, r))

def half(odd: Bool, w: U32) -> U32:
  match odd:
    case True{}:
      U32.shrn(w, 16n)
    case False{}:
      U32.and(w, 65535)

def feature.of(+k: U32, r: Words() & U32) -> Words() & U32:
  (x, w) = r
  (x, half(U32.is_eq(U32.and(k, 1), 1), w))

def feature(x: Words(), +base: U32, +k: U32) -> Words() & U32:
  feature.of(k, Array.get(U32, x, (base + header() + U32.shr(k) : U32)))

def gather.put(ps: Floats() & Floats(), r: Words() & U32) -> Words() & Floats() & Floats():
  (x, +f) = r
  (x, axpy(64n, 1.0, (f * width() : U32), 0, ps))

def gather.step(+base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  (x, ps) = r
  gather.put(ps, feature(x, base, k))

def gather(n: Nat, +base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+p:
      gather(p, base, (k + 1 : U32), gather.step(base, k, r))

def rectify.put(+i: U32, r: Floats() & F32) -> Floats():
  (s, v) = r
  Array.set(F32, s, i, F32.max(v, 0.0))

def rectify(n: Nat, +i: U32, s: Floats()) -> Floats():
  match n:
    case 0n:
      s
    case 1n+p:
      rectify(p, (i + 1 : U32), rectify.put(i, Array.get(F32, s, i)))

def output.bias(s: Floats(), sum: F32, +k: U32, r: Floats() & F32) -> Floats() & Floats():
  (p, b) = r
  (p, Array.set(F32, s, (result_at() + k : U32), (sum + b : F32)))

def output.sum(+k: U32, r: Floats() & Floats() & F32) -> Floats() & Floats():
  (p, (s, sum)) = r
  output.bias(s, sum, k, Array.get(F32, p, (bias_at() + k : U32)))

def output.step(+k: U32, r: Floats() & Floats()) -> Floats() & Floats():
  (p, s) = r
  output.sum(k, dot(64n, (out_at() + k * width() : U32), 0, (p, (s, 0.0))))

def output(n: Nat, +k: U32, r: Floats() & Floats()) -> Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+q:
      output(q, (k + 1 : U32), output.step(k, r))

def direct.put(ps: Floats() & Floats(), r: Words() & U32) -> Words() & Floats() & Floats():
  (x, +f) = r
  (x, axpy(161n, 1.0, (direct_at() + f * outputs() : U32), result_at(), ps))

def direct.step(+base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  (x, ps) = r
  direct.put(ps, feature(x, base, k))

def direct(n: Nat, +base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+p:
      direct(p, base, (k + 1 : U32), direct.step(base, k, r))

def forward.rectified(x: Words(), r: Floats() & Floats()) -> Words() & Floats() & Floats():
  (p, s) = r
  (x, output(161n, 0, (p, rectify(64n, 0, s))))

def forward.gathered(r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  (x, ps) = r
  forward.rectified(x, ps)

def forward(+count: Nat, +base: U32, x: Words(), p: Floats(), s: Floats()) -> Words() & Floats() & Floats():
  direct(count, base, 0, forward.gathered(gather(count, base, 0, (x, (p, fill(64n, s, 0, 0.0))))))

def bit(w: U32, +k: U32) -> Bool:
  U32.is_eq(U32.and(U32.shrn(w, U32.to_nat(U32.and(k, 31))), 1), 1)

def barred.of(+k: U32, r: Words() & U32) -> Words() & Bool:
  (x, w) = r
  (x, bit(w, k))

def barred(x: Words(), +base: U32, +k: U32) -> Words() & Bool:
  barred.of(k, Array.get(U32, x, (base + 3 + U32.shrn(k, 5n) : U32)))

def minus_inf() -> F32:
  (0.0 - 1.0e30 : F32)

def hide.put(s: Floats(), +k: U32, r: Words() & Bool) -> Words() & Floats():
  match r:
    case (x, True{}):
      (x, Array.set(F32, s, (result_at() + k : U32), minus_inf()))
    case (x, False{}):
      (x, s)

def hide.step(+base: U32, +k: U32, r: Words() & Floats()) -> Words() & Floats():
  (x, s) = r
  hide.put(s, k, barred(x, base, k))

def hide(n: Nat, +base: U32, +k: U32, r: Words() & Floats()) -> Words() & Floats():
  match n:
    case 0n:
      r
    case 1n+p:
      hide(p, base, (k + 1 : U32), hide.step(base, k, r))

type Top is Data:
  Top{at: U32, value: F32}

def top.keep(higher: Bool, a: Top, b: Top) -> Top:
  match higher:
    case True{}:
      a
    case False{}:
      b

def top.with(+k: U32, +v: F32, best: Top) -> Top:
  match best:
    case Top{+at, +value}:
      top.keep(F32.is_gt(v, value), Top{k, v}, Top{at, value})

def top.step(+k: U32, best: Top, r: Floats() & F32) -> Floats() & Top:
  (s, v) = r
  (s, top.with(k, v, best))

def top.next(+k: U32, r: Floats() & Top) -> Floats() & Top:
  (s, best) = r
  top.step(k, best, Array.get(F32, s, (result_at() + k : U32)))

def top(n: Nat, +k: U32, r: Floats() & Top) -> Floats() & Top:
  match n:
    case 0n:
      r
    case 1n+p:
      top(p, (k + 1 : U32), top.next(k, r))

def exp.put(+at: U32, +high: F32, sum: F32, r: Floats() & F32) -> Floats() & F32:
  (s, v) = r
  +e = F32.exp((v - high : F32))
  (Array.set(F32, s, at, e), (sum + e : F32))

def exp.step(+k: U32, +high: F32, r: Floats() & F32) -> Floats() & F32:
  (s, sum) = r
  exp.put((result_at() + k : U32), high, sum, Array.get(F32, s, (result_at() + k : U32)))

def exps(n: Nat, +high: F32, +k: U32, r: Floats() & F32) -> Floats() & F32:
  match n:
    case 0n:
      r
    case 1n+p:
      exps(p, high, (k + 1 : U32), exp.step(k, high, r))

def scale.put(+at: U32, +by: F32, r: Floats() & F32) -> Floats():
  (s, v) = r
  Array.set(F32, s, at, (v * by : F32))

def scale(n: Nat, +by: F32, +at: U32, s: Floats()) -> Floats():
  match n:
    case 0n:
      s
    case 1n+p:
      scale(p, by, (at + 1 : U32), scale.put(at, by, Array.get(F32, s, at)))

def sigmoid(v: F32) -> F32:
  (1.0 / (1.0 + F32.exp((0.0 - v : F32))) : F32)

def log_loss(p: F32) -> F32:
  (0.0 - F32.log(F32.max(p, 0.000000000001)) : F32)

type Sample is Data:
  Sample{count: U32, target: U32, win: F32}

type Rule is Data:
  Rule{temper: F32, cap: F32, share: F32}

def advantage(+win: F32, +v: F32, rule: Rule) -> F32:
  match rule:
    case Rule{temper, cap, share}:
      F32.min(F32.exp(((win - v) * temper : F32)), cap)

def value_share(rule: Rule) -> F32:
  match rule:
    case Rule{temper, cap, share}:
      share

type Score is Data:
  Score{chance: F32, hit: Bool, value: F32}

def tally(d: Floats(), +target: U32, +win: F32, score: Score) -> Floats():
  match score:
    case Score{chance, hit, +value}:
      +at = stat_at()
      d1 = add_to(d, at, 1.0)
      d2 = add_to(d1, (at + 1 : U32), log_loss(chance))
      d3 = add_to(d2, (at + 2 : U32), F32.from_nat(U32.to_nat(Bool.to_u32(hit))))
      add_to(d3, (at + 3 : U32), F32.square((win - value : F32)))

def delta.put(+target: U32, +win: F32, +value: F32, +rule: Rule, best: Top, r: Floats() & F32) -> Floats() & Score:
  match best:
    case Top{at, high}:
      (s, +chance) = r
      +w = advantage(win, value, rule)
      s1 = scale(160n, w, result_at(), s)
      s2 = add_to(s1, (result_at() + target : U32), (0.0 - w : F32))
      s3 = Array.set(F32, s2, (result_at() + value_slot() : U32), ((value - win) * value_share(rule) : F32))
      (s3, Score{chance, U32.is_eq(at, target), value})

def delta.normal(+target: U32, +win: F32, +value: F32, +rule: Rule, best: Top, r: Floats() & F32) -> Floats() & Score:
  (s, sum) = r
  s1 = scale(160n, (1.0 / sum : F32), result_at(), s)
  delta.put(target, win, value, rule, best, Array.get(F32, s1, (result_at() + target : U32)))

def high_of(best: Top) -> F32:
  match best:
    case Top{at, high}:
      high

def delta.top(+target: U32, +win: F32, +value: F32, +rule: Rule, r: Floats() & Top) -> Floats() & Score:
  (s, +best) = r
  delta.normal(target, win, value, rule, best, exps(160n, high_of(best), 0, (s, 0.0)))

def delta.value(+target: U32, +win: F32, +rule: Rule, r: Floats() & F32) -> Floats() & Score:
  (s, v) = r
  delta.top(target, win, sigmoid(v), rule, top(160n, 0, (s, Top{0, minus_inf()})))

def delta(+target: U32, +win: F32, +rule: Rule, s: Floats()) -> Floats() & Score:
  delta.value(target, win, rule, Array.get(F32, s, (result_at() + value_slot() : U32)))

def spread.bias(+k: U32, +e: F32, p: Floats(), r: Floats() & Floats()) -> Floats() & Floats() & Floats():
  (s, d) = r
  (p, (s, add_to(d, (bias_at() + k : U32), e)))

def spread.down(+k: U32, +e: F32, d: Floats(), r: Floats() & Floats()) -> Floats() & Floats() & Floats():
  (p, s) = r
  spread.bias(k, e, p, axpy(64n, e, 0, (out_at() + k * width() : U32), (s, d)))

def spread.if(+k: U32, +e: F32, p: Floats(), d: Floats(), s: Floats(), idle: Bool) -> Floats() & Floats() & Floats():
  match idle:
    case True{}:
      (p, (s, d))
    case False{}:
      spread.down(k, e, d, axpy(64n, e, (out_at() + k * width() : U32), back_at(), (p, s)))

def spread.read(+k: U32, p: Floats(), d: Floats(), r: Floats() & F32) -> Floats() & Floats() & Floats():
  (s, +e) = r
  spread.if(k, e, p, d, s, F32.is_eq(e, 0.0))

def spread.step(+k: U32, r: Floats() & Floats() & Floats()) -> Floats() & Floats() & Floats():
  (p, (s, d)) = r
  spread.read(k, p, d, Array.get(F32, s, (result_at() + k : U32)))

def spread(n: Nat, +k: U32, r: Floats() & Floats() & Floats()) -> Floats() & Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+q:
      spread(q, (k + 1 : U32), spread.step(k, r))

def gate.if(+i: U32, s: Floats(), off: Bool) -> Floats():
  match off:
    case True{}:
      Array.set(F32, s, (back_at() + i : U32), 0.0)
    case False{}:
      s

def gate.put(+i: U32, r: Floats() & F32) -> Floats():
  (s, v) = r
  gate.if(i, s, F32.is_le(v, 0.0))

def gate(n: Nat, +i: U32, s: Floats()) -> Floats():
  match n:
    case 0n:
      s
    case 1n+p:
      gate(p, (i + 1 : U32), gate.put(i, Array.get(F32, s, i)))

def scatter.put(sd: Floats() & Floats(), r: Words() & U32) -> Words() & Floats() & Floats():
  (x, +f) = r
  (x, axpy(161n, 1.0, result_at(), (direct_at() + f * outputs() : U32), axpy(64n, 1.0, back_at(), (f * width() : U32), sd)))

def scatter.step(+base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  (x, sd) = r
  scatter.put(sd, feature(x, base, k))

def scatter(n: Nat, +base: U32, +k: U32, r: Words() & Floats() & Floats()) -> Words() & Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+p:
      scatter(p, base, (k + 1 : U32), scatter.step(base, k, r))

type Pass is Type:
  Pass{x: Words(), p: Floats(), s: Floats(), d: Floats()}

def learn.end(p: Floats(), +target: U32, +win: F32, score: Score, r: Words() & Floats() & Floats()) -> Pass:
  (x, (s, d)) = r
  Pass{x, p, s, tally(d, target, win, score)}

def learn.down(x: Words(), +base: U32, count: Nat, +target: U32, +win: F32, score: Score, r: Floats() & Floats() & Floats()) -> Pass:
  (p, (s, d)) = r
  learn.end(p, target, win, score, scatter(count, base, 0, (x, (gate(64n, 0, s), d))))

def learn.back(x: Words(), p: Floats(), d: Floats(), +base: U32, count: Nat, +target: U32, +win: F32, r: Floats() & Score) -> Pass:
  (s, score) = r
  learn.down(x, base, count, target, win, score, spread(161n, 0, (p, (fill(64n, s, back_at(), 0.0), d))))

def learn.hidden(p: Floats(), d: Floats(), +base: U32, +count: Nat, +target: U32, +win: F32, +rule: Rule, r: Words() & Floats()) -> Pass:
  (x, s) = r
  learn.back(x, p, d, base, count, target, win, delta(target, win, rule, s))

def learn.scored(d: Floats(), +base: U32, +count: Nat, +target: U32, +win: F32, +rule: Rule, r: Words() & Floats() & Floats()) -> Pass:
  (x, (p, s)) = r
  learn.hidden(p, d, base, count, target, win, rule, hide(160n, base, 0, (x, s)))

def learn.sample(p: Floats(), s: Floats(), d: Floats(), +base: U32, +rule: Rule, r: Words() & Sample) -> Pass:
  match r:
    case (x, Sample{count, +target, +win}):
      +n = U32.to_nat(count)
      learn.scored(d, base, n, target, win, rule, forward(n, base, x, p, s))

def sample.win(count: U32, target: U32, r: Words() & U32) -> Words() & Sample:
  (x, win) = r
  (x, Sample{count, target, F32.from_nat(U32.to_nat(win))})

def sample.target(+base: U32, count: U32, r: Words() & U32) -> Words() & Sample:
  (x, target) = r
  sample.win(count, target, Array.get(U32, x, (base + 2 : U32)))

def sample.count(+base: U32, r: Words() & U32) -> Words() & Sample:
  (x, count) = r
  sample.target(base, count, Array.get(U32, x, (base + 1 : U32)))

def sample(x: Words(), +base: U32) -> Words() & Sample:
  sample.count(base, Array.get(U32, x, base))

def learn(pass: Pass, +base: U32, +rule: Rule) -> Pass:
  match pass:
    case Pass{x, p, s, d}:
      learn.sample(p, s, d, base, rule, sample(x, base))

type Rate is Data:
  Rate{step: F32, decay: F32, share: F32}

def adjust.param(+i: U32, +rate: Rate, +grad: F32, g: Floats(), +seen: F32, r: Floats() & F32) -> Floats() & Floats():
  match rate:
    case Rate{step, decay, share}:
      (p, +old) = r
      (Array.set(F32, p, i, (old - step * grad / (F32.sqrt(seen) + 0.000001) - decay * old : F32)), g)

def adjust.seen(+i: U32, +rate: Rate, +grad: F32, p: Floats(), r: Floats() & F32) -> Floats() & Floats():
  (g, old) = r
  +seen = (old + grad * grad : F32)
  adjust.param(i, rate, grad, Array.set(F32, g, i, seen), seen, Array.get(F32, p, i))

def adjust.if(+i: U32, +rate: Rate, +grad: F32, p: Floats(), g: Floats(), idle: Bool) -> Floats() & Floats():
  match idle:
    case True{}:
      (p, g)
    case False{}:
      adjust.seen(i, rate, grad, p, Array.get(F32, g, i))

def share_of(rate: Rate) -> F32:
  match rate:
    case Rate{step, decay, share}:
      share

def adjust.keep(d: Floats(), r: Floats() & Floats()) -> Floats() & Floats() & Floats():
  (p, g) = r
  (p, (g, d))

def adjust.grad(+i: U32, +rate: Rate, p: Floats(), g: Floats(), r: Floats() & F32) -> Floats() & Floats() & Floats():
  (d, +total) = r
  adjust.keep(Array.set(F32, d, i, 0.0), adjust.if(i, rate, (total * share_of(rate) : F32), p, g, F32.is_eq(total, 0.0)))

def adjust.step(+i: U32, +rate: Rate, r: Floats() & Floats() & Floats()) -> Floats() & Floats() & Floats():
  (p, (g, d)) = r
  adjust.grad(i, rate, p, g, Array.get(F32, d, i))

def adjust(n: Nat, +rate: Rate, +i: U32, r: Floats() & Floats() & Floats()) -> Floats() & Floats() & Floats():
  match n:
    case 0n:
      r
    case 1n+q:
      adjust(q, rate, (i + 1 : U32), adjust.step(i, rate, r))
