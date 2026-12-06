#pragma once

#include "uiuc/PNG.h"
using namespace uiuc;

PNG grayscale(PNG image);  
PNG createSpotlight(PNG image, int centerX, int centerY);
PNG createSpotlight(PNG image, double centerX, double centerY, double radius, double maxDarken);
PNG illinify(PNG image);
PNG watermark(PNG firstImage, PNG secondImage);
