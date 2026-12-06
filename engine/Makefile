# ChromaLab engine
#
#   make            native CLI            -> build/chromalab
#   make test       engine unit tests     -> build/engine_tests
#   make static     static Linux binary   -> ../bin/chromalab-linux-x64 (used by the Vercel backend)
#   make wasm       WebAssembly module    -> ../public/engine/ (needs Emscripten, see build-wasm.sh)

CXX      ?= g++
OPT      ?= -O2
LDFLAGS  ?=
CXXFLAGS := -std=c++17 $(OPT) -Wall -Wextra -Wno-unused-parameter -I../ImageTransform -Isrc -MMD -MP
BUILD    := build
STATIC_OUT ?= ../bin/chromalab-linux-x64

# Engine + the original ImageTransform project (PNG/HSLAPixel, lodepng and the classic filters)
LIB_SRC := $(wildcard src/Pipeline.cpp src/Registry.cpp src/filters/*.cpp) \
           ../ImageTransform/ImageTransform.cpp \
           ../ImageTransform/uiuc/PNG.cpp \
           ../ImageTransform/uiuc/HSLAPixel.cpp \
           ../ImageTransform/uiuc/lodepng/lodepng.cpp

# ../ImageTransform/x.cpp -> build/obj/ImageTransform/x.o (sources are found through vpath)
vpath %.cpp . ..
to_obj = $(patsubst %.cpp,$(BUILD)/obj/%.o,$(subst ../,,$(1)))
LIB_OBJ  := $(call to_obj,$(LIB_SRC))
CLI_OBJ  := $(call to_obj,src/cli.cpp)
TEST_OBJ := $(call to_obj,tests/engine_tests.cpp ../ImageTransform/uiuc/catch/catchmain.cpp)

.PHONY: all native static test wasm clean

all: native
native: $(BUILD)/chromalab

$(BUILD)/obj/%.o: %.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(BUILD)/chromalab: $(LIB_OBJ) $(CLI_OBJ)
	$(CXX) $^ $(LDFLAGS) -o $@

$(BUILD)/engine_tests: $(LIB_OBJ) $(TEST_OBJ)
	$(CXX) $^ -o $@

test: $(BUILD)/engine_tests
	./$(BUILD)/engine_tests

static: $(LIB_OBJ) $(CLI_OBJ)
	@mkdir -p $(dir $(STATIC_OUT))
	$(CXX) -static -s $^ -o $(STATIC_OUT).tmp
	mv $(STATIC_OUT).tmp $(STATIC_OUT)
	@echo "Built $(STATIC_OUT)"

wasm:
	./build-wasm.sh

clean:
	rm -rf $(BUILD)

-include $(shell find $(BUILD)/obj -name '*.d' 2>/dev/null)
