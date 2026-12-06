// glibc >= 2.34 made MINSIGSTKSZ non-constant, which breaks this bundled Catch
// version; the POSIX signal handler is not needed for these tests.
#define CATCH_CONFIG_NO_POSIX_SIGNALS
#define CATCH_CONFIG_MAIN
#include "catch.hpp"
