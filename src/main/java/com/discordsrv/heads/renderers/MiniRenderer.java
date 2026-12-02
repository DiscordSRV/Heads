package com.discordsrv.heads.renderers;

import com.discordsrv.heads.SkinUtil;

import java.awt.*;
import java.awt.image.BufferedImage;

/**
 * Renders a flat, pixel-art chibi: a big head over a small body, turned slightly toward the viewer's right, with
 * dark outlines. Nothing is projected or shaded; each part is a window into the skin texture drawn as a grid of
 * cells, and the 3/4 look comes from showing the player's right side next to the front:
 *
 * <ul>
 *   <li>Head: the face, with a strip of the right side to its left and a strip of the top above it, as they're
 *       laid out in the texture. The texture's unused corner above the right side is filled with the top.</li>
 *   <li>Right arm (viewer's left): its outer side and front, lower part only.</li>
 *   <li>Torso: the front's upper half, between a column of each side.</li>
 *   <li>Left arm (viewer's right): the outer half of its front, mostly hidden behind the torso.</li>
 *   <li>Legs: the top of both legs, then the bottom rows widened into chunky feet.</li>
 * </ul>
 *
 * The overlay layer is drawn on top of every part. Layout is in design units ({@value #SCALE} px each) on a
 * {@value #WIDTH} × {@value #HEIGHT} unit canvas; parts are sized independently, so cells aren't all square.
 * The head's outline is {@value #HEAD_OUTLINE_SHADE} of the head's average color, the arms'
 * {@value #BODY_OUTLINE_SHADE} of the body's.
 */
public class MiniRenderer implements Renderer {

    private static final int SCALE = 2;
    private static final int WIDTH = 332, HEIGHT = 430;

    private static final double OUTLINE = 11;
    private static final float HEAD_OUTLINE_SHADE = 0.4f;
    private static final float BODY_OUTLINE_SHADE = 0.25f;

    // Head: the face with 5.5 columns of the right side and 3.5 rows of the top, 22 units per texture pixel
    private static final double HEAD_CELL = 22;
    private static final double HEAD_X = OUTLINE + 13, HEAD_Y = OUTLINE;
    private static final double NECK = HEAD_Y + 11.5 * HEAD_CELL + OUTLINE; // bottom of the head's outline

    private static final double ARM_CELL = 12;
    private static final double BODY_CELL = 15;
    private static final double TORSO_X = 115, TORSO_RIGHT = 265;
    private static final double LEGS_Y = NECK + 84;

    /** A run of texture columns starting at (u, v). */
    private record Span(double u, double v, double cols) {}

    /** Spans laid side by side at (x, y), each texture pixel drawn as a cw × ch cell, {@code rows} rows tall. */
    private record Part(double x, double y, double cw, double ch, double rows, Span... spans) {
        double width() {
            double cols = 0;
            for (Span s : spans) cols += s.cols;
            return cols * cw;
        }
    }

    private final int arm; // arm width: 3 for slim skins

    public MiniRenderer(boolean slim) {
        this.arm = slim ? 3 : 4;
    }

    @Override
    public boolean antialiased() {
        return true;
    }

    @Override
    public BufferedImage render(BufferedImage texture) {
        BufferedImage flat = flatten(texture, arm);

        Part head = new Part(HEAD_X, HEAD_Y, HEAD_CELL, HEAD_CELL, 11.5, new Span(2.5, 4.5, 13.5));
        Part torso = new Part(TORSO_X, NECK, BODY_CELL, 14, 6, new Span(19, 20, 10));
        Part legs = new Part(99, LEGS_Y, BODY_CELL, BODY_CELL, 35 / BODY_CELL,
                new Span(2, 20, 6),   // right leg: outer side, front
                new Span(20, 52, 5)); // left leg: front, outer side
        Part feet = new Part(93, LEGS_Y + 35, 22, 12, 3,
                new Span(4, 29, 4),   // right leg front
                new Span(20, 61, 4)); // left leg front
        // Right arm (viewer's left): outer side and front, its right edge against the torso
        double rightArmW = (4 + arm) * ARM_CELL;
        Part rightArm = new Part(TORSO_X - 8 - rightArmW, NECK, ARM_CELL, ARM_CELL, 7, new Span(40, 25, 4 + arm));
        // Left arm (viewer's right): the outer 2 columns of its front
        Part leftArm = new Part(TORSO_RIGHT + 10, NECK + 12, ARM_CELL, ARM_CELL, 6, new Span(36 + arm - 2, 58, 2));

        int headOutline = SkinUtil.applyShading(average(flat, head), HEAD_OUTLINE_SHADE);
        int bodyOutline = SkinUtil.applyShading(average(flat, torso, legs, feet, rightArm, leftArm), BODY_OUTLINE_SHADE);

        BufferedImage canvas = new BufferedImage(WIDTH * SCALE, HEIGHT * SCALE, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = canvas.createGraphics();

        draw(canvas, flat, head);
        // The head's outline leaves its corners out, rounding them off
        g.setColor(new Color(headOutline, true));
        double headW = head.width(), headH = head.rows * HEAD_CELL;
        fill(g, HEAD_X, HEAD_Y - OUTLINE, headW, OUTLINE);
        fill(g, HEAD_X, HEAD_Y + headH, headW, OUTLINE);
        fill(g, HEAD_X - OUTLINE, HEAD_Y, OUTLINE, headH);
        fill(g, HEAD_X + headW, HEAD_Y, OUTLINE, headH);

        draw(canvas, flat, torso);
        draw(canvas, flat, legs);
        draw(canvas, flat, feet);

        // Arms go over the head's outline, torso and legs, in fully outlined boxes
        g.setColor(new Color(bodyOutline, true));
        fill(g, rightArm.x - OUTLINE, rightArm.y - OUTLINE, rightArm.width() + 2 * OUTLINE, rightArm.rows * ARM_CELL + 2 * OUTLINE);
        fill(g, leftArm.x - OUTLINE, leftArm.y - OUTLINE, leftArm.width() + 2 * OUTLINE, leftArm.rows * ARM_CELL + 2 * OUTLINE);
        g.dispose();
        draw(canvas, flat, rightArm);
        draw(canvas, flat, leftArm);

        return canvas;
    }

    /**
     * The 64 × 64 texture with every overlay layer flattened onto its base, the base made opaque, old skins given
     * mirrored left limbs, and the unused corner above the head's right side filled with the top of the head.
     */
    private static BufferedImage flatten(BufferedImage texture, int arm) {
        boolean old = SkinUtil.isOldSkin(texture);
        BufferedImage flat = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = flat.createGraphics();
        g.drawImage(BoxModel.opaque(texture), 0, 0, null);

        if (old) {
            mirrorLimb(flat, 40, 16, 32, 48, arm); // right arm -> left arm
            mirrorLimb(flat, 0, 16, 16, 48, 4);    // right leg -> left leg
        }

        // Hat. Old skins with a fully opaque hat region don't use it (Minecraft's legacy transparency rule)
        if (!old || !SkinUtil.isOpaque(texture, 32, 0, 32, 16)) {
            overlay(g, texture, 32, 0, 0, 0, 32, 16);
        }
        if (!old) {
            overlay(g, texture, 16, 32, 16, 16, 24, 16); // jacket
            overlay(g, texture, 40, 32, 40, 16, 16, 16); // right sleeve
            overlay(g, texture, 48, 48, 32, 48, 16, 16); // left sleeve
            overlay(g, texture, 0, 32, 0, 16, 16, 16);   // right pants
            overlay(g, texture, 0, 48, 16, 48, 16, 16);  // left pants
        }

        g.drawImage(flat.getSubimage(8, 0, 8, 8), 0, 0, null);
        g.dispose();
        return flat;
    }

    private static void overlay(Graphics2D g, BufferedImage texture, int u, int v, int x, int y, int w, int h) {
        g.drawImage(texture.getSubimage(u, v, w, h), x, y, null);
    }

    /**
     * Copies a limb's faces (w × 12 × 4 box at (u, v)) to the box at (du, dv) mirrored, the way Minecraft draws
     * old skins' left limbs: every face flipped horizontally, with the left and right faces swapped.
     */
    private static void mirrorLimb(BufferedImage flat, int u, int v, int du, int dv, int w) {
        int d = 4, h = 12;
        mirrorFace(flat, u + d, v, du + d, dv, w, d);                     // top
        mirrorFace(flat, u + d + w, v, du + d + w, dv, w, d);             // bottom
        mirrorFace(flat, u, v + d, du + d + w, dv + d, d, h);             // right -> left
        mirrorFace(flat, u + d, v + d, du + d, dv + d, w, h);             // front
        mirrorFace(flat, u + d + w, v + d, du, dv + d, d, h);             // left -> right
        mirrorFace(flat, u + 2 * d + w, v + d, du + 2 * d + w, dv + d, w, h); // back
    }

    private static void mirrorFace(BufferedImage flat, int u, int v, int du, int dv, int w, int h) {
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                flat.setRGB(du + w - 1 - x, dv + y, flat.getRGB(u + x, v + y));
            }
        }
    }

    /** Draws a part's texture cells, sampling the texture pixel under each canvas pixel's center. */
    private static void draw(BufferedImage canvas, BufferedImage flat, Part part) {
        int x0 = px(part.x), x1 = px(part.x + part.width());
        int y0 = px(part.y), y1 = px(part.y + part.rows * part.ch);
        for (int py = y0; py < y1; py++) {
            double row = ((py + 0.5) / SCALE - part.y) / part.ch;
            for (int px = x0; px < x1; px++) {
                double col = ((px + 0.5) / SCALE - part.x) / part.cw;
                for (Span s : part.spans) {
                    if (col < s.cols) {
                        canvas.setRGB(px, py, flat.getRGB((int) Math.floor(s.u + col), (int) Math.floor(s.v + row)));
                        break;
                    }
                    col -= s.cols;
                }
            }
        }
    }

    /** The average color of the texture pixels the parts show, counting each pixel once per part. */
    private static int average(BufferedImage flat, Part... parts) {
        long r = 0, g = 0, b = 0, n = 0;
        for (Part part : parts) {
            for (Span s : part.spans) {
                for (int v = (int) Math.floor(s.v); v < Math.ceil(s.v + part.rows); v++) {
                    for (int u = (int) Math.floor(s.u); u < Math.ceil(s.u + s.cols); u++) {
                        int argb = flat.getRGB(u, v);
                        r += (argb >> 16) & 0xFF;
                        g += (argb >> 8) & 0xFF;
                        b += argb & 0xFF;
                        n++;
                    }
                }
            }
        }
        return 0xFF000000 | (int) (r / n) << 16 | (int) (g / n) << 8 | (int) (b / n);
    }

    private static void fill(Graphics2D g, double x, double y, double w, double h) {
        int x0 = px(x), y0 = px(y);
        g.fillRect(x0, y0, px(x + w) - x0, px(y + h) - y0);
    }

    private static int px(double units) {
        return (int) Math.round(units * SCALE);
    }
}
