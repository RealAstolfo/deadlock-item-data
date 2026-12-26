BEND = bend
CC = clang
WORK = work
OUT = site/model-1.json

retrain: build/suggest.mjs build/wins.mjs build/sales.mjs build/train
	node model/retrain.js $(WORK) $(OUT)

build/%.mjs: model/%.bend
	mkdir -p build
	$(BEND) $< -o $@

build/net.mjs build/suggest.mjs build/wins.mjs build/sales.mjs build/train.c: model/net.bend

build/suggest.mjs: model/rules.bend

build/train.c: model/train.bend
	mkdir -p build
	$(BEND) $< -o $@

build/train: build/train.c
	$(CC) -std=c11 -O3 -march=native $< -lpthread -lm -o $@

.PHONY: retrain
