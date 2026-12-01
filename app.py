from flask import Flask, jsonify, request, send_from_directory
import rules

app = Flask(__name__, static_folder="static", static_url_path="/static")
STATE = {"g": None}


def _err(msg, code=400):
    g = STATE["g"]
    return jsonify({"error": msg, "state": rules.view(g) if g else None}), code


@app.get("/")
def index():
    return send_from_directory("static", "index.html")


@app.post("/api/new")
def new():
    d = request.get_json(silent=True) or {}
    try:
        STATE["g"] = rules.new_game(d.get("players", 4), d.get("names"), seed=d.get("seed"))
    except rules.RuleError as e:
        return _err(str(e))
    return jsonify(rules.view(STATE["g"]))


@app.get("/api/state")
def state():
    return jsonify(rules.view(STATE["g"])) if STATE["g"] else _err("尚未開局", 404)


@app.post("/api/action")
def action():
    if not STATE["g"]:
        return _err("尚未開局", 404)
    try:
        rules.act(STATE["g"], request.get_json(silent=True) or {})
    except rules.RuleError as e:
        return _err(str(e), 409)
    return jsonify(rules.view(STATE["g"]))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
