import assert from 'node:assert/strict';
import { receiverText } from './host';

export const TRIAL_VERSION = '0.4.0-trial';

/**
 * The released receiver plus the layered player, for timing on one real board.
 * The released sketch is never changed. Each edit must match it exactly once.
 * The v5 path keeps every released line.
 */
export function trialText() {
  let text = receiverText();
  const after = (anchor: string, added: string) => put(anchor, anchor + added);
  const put = (anchor: string, replacement: string) => {
    assert.equal(text.split(anchor).length, 2, 'Expected once in the receiver: ' + anchor);
    text = text.replace(anchor, () => replacement);
  };
  after('#include "LightTest.h"\n', '#include "layers.h"\n');
  after(
    'AnimationTable<MAX_EVENTS> animations;\n',
    `layered::Player layers;
bool layeredShow = false;
`,
  );
  // The header decides which player loads. A failed load never tries the other one.
  put(
    '    if (header.version != 5 || header.eventCount > MAX_EVENTS)\n',
    `    layeredShow = false;
    if (header.version == 6)
    {
        bool loaded = f.seek(0) && layers.load(f) && propID <= layers.header.props;
        f.close();
        if (!loaded) return false;
        // Format L1 describes one kind of strip. It has no LED type or color order.
        numLeds = layers.header.leds;
        myConfig = {numLeds, LED_WS2812B, COLOR_GRB, layers.header.cap, {0, 0, 0}};
        showLength = 0;
        showEndTime = 0;
        for (int i = 0; i < layers.header.layers; i++)
            showEndTime = max(showEndTime, layers.layers[i].end);
        layeredShow = true;
        return true;
    }

    if (header.version != 5 || header.eventCount > MAX_EVENTS)
`,
  );
  put(
    'void renderRange()\n{',
    `void drawShow()
{
    if (!layeredShow)
    {
        checkSchedule();
        renderFrame();
        return;
    }
    for (uint16_t i = 0; i < numLeds; i++)
        strip.setPixelColor(i, makeColorFromPacked(layers.pixel(currentShowTime, i)));
    lastActiveAnimationTime = millis();
    lastRenderedEffectType = CMD_SOLID_COLOR;
    markDirty();
}

void renderRange()
{`,
  );
  put(
    `            checkSchedule();
            renderFrame();
        }
    }
    else
`,
    `            const uint32_t began = micros();
            drawShow();
            noteFrame(began, micros());
        }
    }
    else
`,
  );
  // Drawing excludes sending to the strip for layered shows. A frame is the time between draws.
  put(
    '// ====================== MAIN LOOP ============================\n',
    `// ====================== TRIAL TIMING =========================
void noteFrame(uint32_t began, uint32_t ended)
{
    static uint32_t frames = 0, drawSum = 0, drawMost = 0, gapMost = 0, last = 0, reported = 0;
    const uint32_t draw = ended - began;
    // A long gap means the show was stopped, not a slow frame.
    if (last && began - last < 1000000) gapMost = max(gapMost, began - last);
    last = began;
    frames++;
    drawSum += draw;
    drawMost = max(drawMost, draw);
    if (millis() - reported < 1000) return;
    if (Serial && frames)
        Serial.printf("TRIAL v%d t=%lu frames=%lu draw_avg_us=%lu draw_max_us=%lu frame_max_us=%lu free_heap=%d\\n",
                      layeredShow ? 6 : 5, (unsigned long)currentShowTime, (unsigned long)frames,
                      (unsigned long)(drawSum / frames), (unsigned long)drawMost, (unsigned long)gapMost,
                      rp2040.getFreeHeap());
    frames = drawSum = drawMost = gapMost = 0;
    reported = millis();
}

// ====================== MAIN LOOP ============================
`,
  );
  put('firmware=0.3.0\\nformat=5\\n', `firmware=${TRIAL_VERSION}\\nformat=5\\nformats=5,6\\nfeatures=L1\\n`);
  put('display.println(F("Firmware 0.3.0"));', `display.println(F("TRIAL ${TRIAL_VERSION}"));`);
  put('@version 0.3.0', '@version ' + TRIAL_VERSION);
  return text;
}
