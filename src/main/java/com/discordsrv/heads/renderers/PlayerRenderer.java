package com.discordsrv.heads.renderers;

import com.discordsrv.heads.SkinUtil;

import java.awt.image.BufferedImage;

/**
 * Renders a full orthographic 3D player in a neutral standing pose from the given {@link View}.
 * Output is ARGB with a transparent background and a quarter of a skin pixel of padding.
 *
 * The base layer is drawn fully opaque (as Minecraft does), with the overlay layer on top.
 * Slim (Alex) skins get 3 px wide arms, attached to the torso.
 */
public class PlayerRenderer implements Renderer {

    /** Turned 35° toward the player's left, looking down 15°. */
    public static final View LEFT = new View(35, 15);
    /** Turned 35° toward the player's right, looking down 15°. */
    public static final View RIGHT = new View(-35, 15);

    // Overlay boxes are slightly expanded so they sit just outside the base layer (same as Minecraft)
    private static final double HAT_EXPAND   = 0.5;
    private static final double LAYER_EXPAND = 0.25;

    private static final int PADDING = (int) BoxModel.SCALE / 4;

    /**
     * How the model's parts are sized relative to a standard player. Each part is scaled uniformly, so textures
     * keep their aspect ratio.
     *
     * @param head scale of the head
     * @param body scale of the torso, arms and legs
     */
    public record Proportions(double head, double body) {
        public static final Proportions NORMAL = new Proportions(1, 1);
        /** Chibi style: a normal-size head on a 0.625× body. */
        public static final Proportions CHIBI = new Proportions(1, 0.625);
    }

    private final View view;
    private final boolean slim;
    private final Proportions proportions;

    public PlayerRenderer(View view, boolean slim) {
        this(view, slim, Proportions.NORMAL);
    }

    public PlayerRenderer(View view, boolean slim, Proportions proportions) {
        this.view = view;
        this.slim = slim;
        this.proportions = proportions;
    }

    @Override
    public BufferedImage render(BufferedImage texture) {
        return buildModel(texture, slim, proportions).render(view, true, PADDING);
    }

    @Override
    public boolean antialiased() {
        return true;
    }

    /**
     * Each box is given by its texture size, its bounds and the top-left corner of its standard Minecraft UV layout.
     * With {@link Proportions#NORMAL} the bounds match the texture sizes: legs at y=0..12, torso and arms at 12..24
     * and the head at 24..32.
     */
    private static BoxModel buildModel(BufferedImage tex, boolean slim, Proportions p) {
        boolean old = SkinUtil.isOldSkin(tex);
        int arm = slim ? 3 : 4; // arm width
        BufferedImage opaque = BoxModel.opaque(tex);
        BoxModel model = new BoxModel();

        double b = p.body();
        double limb = 12 * b;              // height of the torso, arms and legs
        double hip = limb, neck = 2 * limb;
        double half = 4 * p.head();        // half the head's size
        double crown = neck + 2 * half;
        double sh = 4 * b;                 // half the torso's width (also a leg's width)
        double dz = 2 * b;                 // half the torso's and limbs' depth
        double aw = arm * b;               // arm width

        // HEAD (8×8×8)
        model.addBase(opaque, 8, 8, 8, -half, neck, -half, half, crown, half, 0, 0, false);
        // BODY (8×12×4)
        model.addBase(opaque, 8, 12, 4, -sh, hip, -dz, sh, neck, dz, 16, 16, false);
        // RIGHT ARM (4×12×4, or 3×12×4 if slim, player's right = -X side)
        model.addBase(opaque, arm, 12, 4, -sh - aw, hip, -dz, -sh, neck, dz, 40, 16, false);
        // RIGHT LEG (4×12×4)
        model.addBase(opaque, 4, 12, 4, -sh, 0, -dz, 0, hip, dz, 0, 16, false);

        // Old skins have no left limb textures: mirror the right ones
        if (old) {
            model.addBase(opaque, 4, 12, 4, sh, hip, -dz, sh + aw, neck, dz, 40, 16, true);
            model.addBase(opaque, 4, 12, 4, 0, 0, -dz, sh, hip, dz, 0, 16, true);
        } else {
            model.addBase(opaque, arm, 12, 4, sh, hip, -dz, sh + aw, neck, dz, 32, 48, false);
            model.addBase(opaque, 4, 12, 4, 0, 0, -dz, sh, hip, dz, 16, 48, false);
        }

        // HAT (helm). Old skins with a fully opaque hat region don't use it (Minecraft's legacy transparency rule)
        if (!old || !SkinUtil.isOpaque(tex, 32, 0, 32, 16)) {
            model.addOverlay(tex, 8, 8, 8, -half, neck, -half, half, crown, half, 32, 0, false, HAT_EXPAND);
        }

        if (!old) {
            // JACKET
            model.addOverlay(tex, 8, 12, 4, -sh, hip, -dz, sh, neck, dz, 16, 32, false, LAYER_EXPAND);
            // RIGHT SLEEVE
            model.addOverlay(tex, arm, 12, 4, -sh - aw, hip, -dz, -sh, neck, dz, 40, 32, false, LAYER_EXPAND);
            // LEFT SLEEVE
            model.addOverlay(tex, arm, 12, 4, sh, hip, -dz, sh + aw, neck, dz, 48, 48, false, LAYER_EXPAND);
            // RIGHT PANTS
            model.addOverlay(tex, 4, 12, 4, -sh, 0, -dz, 0, hip, dz, 0, 32, false, LAYER_EXPAND);
            // LEFT PANTS
            model.addOverlay(tex, 4, 12, 4, 0, 0, -dz, sh, hip, dz, 0, 48, false, LAYER_EXPAND);
        }

        return model;
    }
}
