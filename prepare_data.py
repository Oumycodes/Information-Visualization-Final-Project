"""Clean NASA's Meteorite Landings data for the dashboard.

Input:  raw/Meteorite_Landings.csv  (data.nasa.gov, 45,716 rows)
Output: data/meteorites.csv         one row per meteorite with usable coordinates
        data/class_tree.json        Type -> Group -> Class hierarchy with counts

Run:    python3 prepare_data.py
"""
import json
import re
from pathlib import Path

import pandas as pd

RAW = Path("raw/Meteorite_Landings.csv")
OUT = Path("data")


def classify(rc: str):
    """Map a recclass string to (type, group)."""
    c = rc.strip()
    low = c.lower()

    if low.startswith("iron") or low.startswith("relict iron"):
        m = re.match(r"iron,\s*([^\s?]+)", c, re.I)
        g = m.group(1).split("-")[0] if m else "Ungrouped iron"
        if g.lower() in ("ungrouped", "?"):
            g = "Ungrouped iron"
        return "Iron", g
    if low.startswith("pallasite"):
        return "Stony-iron", "Pallasite"
    if low.startswith("mesosiderite"):
        return "Stony-iron", "Mesosiderite"

    achondrites = [
        ("eucrite", "HED"), ("diogenite", "HED"), ("howardite", "HED"),
        ("ureilite", "Ureilite"), ("martian", "Martian"), ("lunar", "Lunar"),
        ("aubrite", "Aubrite"), ("angrite", "Angrite"), ("acapulcoite", "Primitive"),
        ("lodranite", "Primitive"), ("winonaite", "Primitive"), ("brachinite", "Primitive"),
        ("achondrite", "Other achondrite"),
    ]
    for key, g in achondrites:
        if low.startswith(key):
            return "Achondrite", g

    if low.startswith("unknown") or low.startswith("stone-uncl") or low.startswith("fusion crust") \
            or low.startswith("impact melt") or low.startswith("relict"):
        return "Unclassified", "Unclassified"

    # chondrites
    if re.match(r"^ll", low):
        return "Chondrite", "LL (ordinary)"
    if re.match(r"^l[\d~/\-(\s]|^l$|^l-", low):
        return "Chondrite", "L (ordinary)"
    if re.match(r"^h[\d~/\-(\s?]|^h$|^h-|^h\?", low):
        return "Chondrite", "H (ordinary)"
    if re.match(r"^(ol|om|om-)|^ordinary|^chondrite-ung|^chondrite", low):
        return "Chondrite", "Other chondrite"
    if re.match(r"^c", low):
        return "Chondrite", "Carbonaceous"
    if re.match(r"^e", low):
        return "Chondrite", "Enstatite"
    if re.match(r"^r\d|^r$|^r3", low):
        return "Chondrite", "Rumuruti"
    if re.match(r"^k", low):
        return "Chondrite", "Kakangari"
    return "Other", "Other"


def main():
    df = pd.read_csv(RAW)
    n_raw = len(df)
    df = df.rename(columns={"mass (g)": "mass", "reclat": "lat", "reclong": "lon"})

    df = df[df["nametype"] == "Valid"]
    df = df.dropna(subset=["lat", "lon"])
    df = df[~((df["lat"] == 0) & (df["lon"] == 0))]
    df = df[df["lon"].between(-180, 180) & df["lat"].between(-90, 90)]
    # invalid years: missing, or in the future relative to the 2013 snapshot
    df.loc[(df["year"] > 2013) | (df["year"] < 800), "year"] = pd.NA

    df[["type", "group"]] = df["recclass"].apply(lambda r: pd.Series(classify(r)))
    df["region"] = (df["lat"] < -60).map({True: "Antarctica", False: "Elsewhere"})

    out = df[["name", "id", "recclass", "group", "type", "mass", "fall", "year", "lat", "lon", "region"]].copy()
    out["year"] = out["year"].astype("Int64")
    OUT.mkdir(exist_ok=True)
    out.to_csv(OUT / "meteorites.csv", index=False, float_format="%.5g")

    tree = {"name": "All", "children": []}
    for t, tg in out.groupby("type"):
        tnode = {"name": t, "children": []}
        for g, gg in tg.groupby("group"):
            tnode["children"].append({"name": g, "children": [
                {"name": c, "value": int(n)} for c, n in gg["recclass"].value_counts().items()
            ]})
        tree["children"].append(tnode)
    (OUT / "class_tree.json").write_text(json.dumps(tree))

    # sanity checks against the numbers quoted in the proposal
    ant = (out["region"] == "Antarctica").mean()
    falls = out[out["fall"] == "Fell"]
    print(f"raw rows:            {n_raw}")
    print(f"usable coordinates:  {len(out)}")
    print(f"share in Antarctica: {ant:.0%}")
    print(f"observed falls:      {len(falls)}  (in Antarctica: {(falls.region == 'Antarctica').sum()})")
    print(f"median mass found:   {out[out.fall == 'Found'].mass.median():.0f} g")
    print(f"median mass fell:    {falls.mass.median():.0f} g")
    dec = out.dropna(subset=["year"]).assign(dec=lambda d: d.year // 10 * 10).dec.value_counts()
    print(f"records 1960s/1990s: {dec.get(1960)} / {dec.get(1990)}")
    print("types:", out["type"].value_counts().to_dict())


if __name__ == "__main__":
    main()
