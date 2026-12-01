"""規則核心：移植自 main(2).py，行為保持一致（見 README 規則差異）。狀態全在伺服器。"""
import random

ANIMALS = ["豬", "貓咪", "狗", "長頸鹿", "貓熊", "馬", "企鵝", "雞", "老鼠", "鹿", "熊", "牛", "兔子"]
FUNCS = ["交換牌", "查看牌", "透視牌", "身分調查牌", "隨機牌", "反轉牌"]
DESC = {"交換牌": "與指定玩家交換全部手牌", "查看牌": "查看指定玩家的一張手牌",
        "透視牌": "查看指定玩家的全部手牌", "身分調查牌": "查看指定玩家是否持有鬼牌",
        "隨機牌": "選擇並使用任一種功能牌的效果（不含隨機牌）", "反轉牌": "改變抽牌順序"}
NEEDS_TARGET = {"交換牌", "查看牌", "透視牌", "身分調查牌"}


class RuleError(Exception):
    pass


def create_deck():
    d = [("animal", a) for a in ANIMALS for _ in range(4)] + [("function", f) for f in FUNCS] + [("ghost", "鬼牌")]
    return [{"id": i, "kind": k, "name": n} for i, (k, n) in enumerate(d)]


def new_game(n, names=None, seed=None, deck=None):
    if not isinstance(n, int) or not 2 <= n <= 8:
        raise RuleError("玩家人數必須為 2~8 人")
    rng = random.Random(seed)
    names = [(str((names or [])[i]).strip()[:8] if i < len(names or []) and str(names[i]).strip() else f"玩家{i+1}") for i in range(n)]
    fixed = deck is not None            # 測試可傳入固定牌序（不洗牌）；正式遊玩一律洗牌
    deck = deck if fixed else create_deck()
    if not fixed:
        rng.shuffle(deck)
    g = {"players": [{"id": i, "name": names[i], "hand": [], "in_game": True} for i in range(n)],
         "discard": [], "direction": 1, "version": 0, "phase": "handoff", "note": None,
         "events": [], "loser": None, "rng": rng, "log": []}
    for i, c in enumerate(deck):                      # deal_cards：前面的玩家多拿
        g["players"][i % n]["hand"].append(c)
    for p in g["players"]:
        _pairs(g, p)
    _drop_empty(g)
    g["current"] = next(p["id"] for p in g["players"] if p["in_game"])
    _shuffle_hands(g)
    return g


def _shuffle_hands(g):
    for p in g["players"]:
        g["rng"].shuffle(p["hand"])


def _pairs(g, p):
    seen, out = {}, []
    for c in list(p["hand"]):
        if c["kind"] != "animal":
            continue
        if c["name"] in seen:
            a = seen.pop(c["name"])
            p["hand"].remove(a); p["hand"].remove(c)
            g["discard"] += [a, c]; out.append(c["name"])
        else:
            seen[c["name"]] = c
    return out


def _drop_empty(g):
    ev = []
    for p in g["players"]:
        if p["in_game"] and not p["hand"]:
            p["in_game"] = False
            ev.append({"type": "out", "player": p["id"]})
    return ev


def next_of(g, i):
    n = len(g["players"])
    for s in range(1, n + 1):
        p = g["players"][(i + s * g["direction"]) % n]
        if p["id"] != i and p["in_game"]:
            return p["id"]
    return None


def _over(g):
    act = [p for p in g["players"] if p["in_game"]]
    return len(act) <= 1 or not any(c["kind"] == "animal" for p in act for c in p["hand"])


def _target(g, a, me):
    t = a.get("target")
    if not isinstance(t, int) or not 0 <= t < len(g["players"]) or t == me["id"] or not g["players"][t]["in_game"]:
        raise RuleError("請選擇仍在遊戲中的其他玩家")
    return g["players"][t]


def _effect(g, me, name, a, ev):
    if name == "反轉牌":
        g["direction"] *= -1
        ev.append({"type": "reverse", "player": me["id"], "direction": g["direction"]})
        return
    t = _target(g, a, me)
    ev.append({"type": "func", "player": me["id"], "target": t["id"], "card": name})
    if name == "交換牌":
        me["hand"], t["hand"] = t["hand"], me["hand"]
        g["note"] = f"已與 {t['name']} 交換全部手牌。"
    elif name == "查看牌":
        if not t["hand"]:
            raise RuleError("對方沒有手牌")
        i = a.get("index")
        if not isinstance(i, int) or not 0 <= i < len(t["hand"]):
            raise RuleError("牌位置不合法")
        g["note"] = f"{t['name']} 的第 {i+1} 張牌是：{t['hand'][i]['name']}"
    elif name == "透視牌":
        g["note"] = f"{t['name']} 的手牌：" + "、".join(c["name"] for c in t["hand"])
    elif name == "身分調查牌":
        g["note"] = f"{t['name']} " + ("持有鬼牌！" if any(c["kind"] == "ghost" for c in t["hand"]) else "沒有鬼牌。")


def act(g, a):
    """套用一個動作並回傳公開事件。驗證版本、階段、行動者與參數；失敗不改狀態。"""
    if g["phase"] == "over":
        raise RuleError("遊戲已結束，請重開")
    if a.get("version") != g["version"]:
        raise RuleError("畫面已過期，已為你同步最新狀態")
    me, t, ev = g["players"][g["current"]], a.get("type"), []
    if t == "ready" and g["phase"] == "handoff":
        g["note"], g["phase"] = None, ("play" if any(c["kind"] == "function" for c in me["hand"]) else "draw")
    elif t == "skip_func" and g["phase"] == "play":
        g["phase"] = "draw"
    elif t == "use_func" and g["phase"] == "play":
        card = next((c for c in me["hand"] if c["id"] == a.get("card_id") and c["kind"] == "function"), None)
        if not card:
            raise RuleError("你沒有這張功能牌")
        eff = card["name"]
        if eff == "隨機牌":
            eff = a.get("as")
            if eff not in FUNCS or eff == "隨機牌":
                raise RuleError("請選擇隨機牌要使用的效果（不含隨機牌）")
        snapshot = (me["hand"][:], g["note"])
        me["hand"].remove(card)                       # 先移出，與原程式 play_function_card 一致
        try:
            _effect(g, me, eff, a, ev)
        except RuleError:
            me["hand"] = snapshot[0]; g["note"] = snapshot[1]
            raise
        g["discard"].append(card)
        ev.insert(0, {"type": "use", "player": me["id"], "card": card["name"], "as": eff})
        g["phase"] = "draw"
    elif t == "draw" and g["phase"] == "draw":
        tid = next_of(g, me["id"])
        tgt = g["players"][tid] if tid is not None else None
        if tgt is None or not tgt["hand"]:
            g["note"] = "沒有可以抽牌的對象。"
        else:
            i = a.get("index")
            if not isinstance(i, int) or not 0 <= i < len(tgt["hand"]):
                raise RuleError("牌位置不合法")
            c = tgt["hand"].pop(i); me["hand"].append(c)
            ev.append({"type": "draw", "from": tid, "to": me["id"], "slot": i})
            pr = _pairs(g, me)
            for name in pr:
                ev.append({"type": "pair", "player": me["id"], "animal": name})
            g["note"] = f"你抽到：【{c['name']}】" + (f"，配對成功丟棄 {'、'.join(pr)}" if pr else "，無法配對，留在手上")
        g["phase"] = "turn_end"
    elif t == "end_turn" and g["phase"] == "turn_end":
        ev += _drop_empty(g)
        if _over(g):
            g["phase"] = "over"
            g["loser"] = next(p["id"] for p in g["players"] if any(c["kind"] == "ghost" for c in p["hand"]))
            ev.append({"type": "reveal", "loser": g["loser"]})
        else:
            g["current"] = next_of(g, me["id"]) if next_of(g, me["id"]) is not None else me["id"]
            _shuffle_hands(g)
            g["phase"], g["note"] = "handoff", None
    else:
        raise RuleError("目前階段不能執行這個動作")
    g["version"] += 1
    g["events"] = ev
    return ev


def total_cards(g):
    return len(g["discard"]) + sum(len(p["hand"]) for p in g["players"])


def view(g):
    """依身分裁切：只有輪到者且已完成交棒，才含私密手牌與備註。"""
    cur = g["players"][g["current"]]
    show = g["phase"] in ("play", "draw", "turn_end")
    nxt = next_of(g, cur["id"]) if g["phase"] != "over" else None
    v = {"version": g["version"], "phase": g["phase"], "current": cur["id"], "direction": g["direction"],
         "players": [{"id": p["id"], "name": p["name"], "count": len(p["hand"]), "in_game": p["in_game"]} for p in g["players"]],
         "draw_target": nxt, "discard_pairs": len(g["discard"]) // 2,
         "discard_top": next((c["name"] for c in reversed(g["discard"]) if c["kind"] == "animal"), None),
         "events": g["events"], "loser": g["loser"], "funcs": DESC}
    if show:
        v["hand"] = [{"id": c["id"], "kind": c["kind"], "name": c["name"]} for c in sorted(cur["hand"], key=lambda c: (c["kind"], c["name"]))]
        v["note"] = g["note"]
    if g["phase"] == "over":
        v["loser_name"] = g["players"][g["loser"]]["name"]
    return v
