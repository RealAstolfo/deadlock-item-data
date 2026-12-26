import Base

type Option is Data:
  Option{item: U32, shop: Bool, owned: Bool, room: Bool, score: Nat}

type Choice is Data:
  Nothing{}
  Chosen{option: Option}

def permitted(o: Option) -> Bool:
  match o:
    case Option{item, shop, owned, room, score}:
      Bool.and(shop, Bool.and(Bool.not(owned), room))

def score_of(o: Option) -> Nat:
  match o:
    case Option{item, shop, owned, room, score}:
      score

def is_chosen(c: Choice) -> Bool:
  match c:
    case Nothing{}:
      False{}
    case Chosen{o}:
      True{}

def prefer(first: Bool, a: Choice, b: Choice) -> Choice:
  match first:
    case True{}:
      a
    case False{}:
      b

def rival(+o: Option, best: Choice) -> Choice:
  match best:
    case Nothing{}:
      Chosen{o}
    case Chosen{+b}:
      prefer(Nat.is_ge(score_of(o), score_of(b)), Chosen{o}, Chosen{b})

def consider(allowed: Bool, o: Option, best: Choice) -> Choice:
  match allowed:
    case True{}:
      rival(o, best)
    case False{}:
      best

def pick(options: List<&2, Option>) -> Choice:
  match options:
    case Nil{}:
      Nothing{}
    case Con{+o, rest}:
      consider(permitted(o), o, pick(rest))
