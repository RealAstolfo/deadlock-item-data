import Base
import ./net.bend as Net
import ./rules.bend as Rules

def scores(count: U32, x: Net.Words(), p: Net.Floats(), s: Net.Floats()) -> Net.Words() & Net.Floats() & Net.Floats():
  Net.forward(U32.to_nat(count), 0, x, p, s)

def pick(options: List<&2, Rules.Option>) -> Rules.Choice:
  Rules.pick(options)
