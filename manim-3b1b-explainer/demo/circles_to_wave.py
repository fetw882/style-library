# 3B1B-style explainer demo (original content): "arrows stacked head-to-tail draw a wave".
# Manim Community (MIT). No LaTeX needed. Every frame follows from the scene timeline.
from manim import *
import numpy as np

BG = "#10141C"
INK = "#F4EFE2"      # caption white
BLUE = "#58C4DD"     # arrow 1
RED = "#FC6255"      # arrow 2
YEL = "#FFD93B"      # the trace / sum
GREEN = "#83C167"
DIM = "#8FA3B8"
SERIF = "Noto Serif CJK SC"
SANS = "Noto Sans CJK SC"
W0 = 14.2222          # reference frame width

config.background_color = BG


class CirclesToWave(MovingCameraScene):
    def construct(self):
        fr = self.camera.frame
        R = 2.0
        C = np.array([-4.2, -0.8, 0.0])
        X0 = -0.8           # where the trace leaves the circles
        K = 1.0            # trace units per radian of time
        SPAN = 7.8

        T = ValueTracker(0.0)        # "time" of the rotation (radians)
        SP = ValueTracker(1.0)       # time speed (slows down in close-up)
        L1 = ValueTracker(0.0)       # arrow 1 length
        L2 = ValueTracker(0.0)       # arrow 2 length
        Z = ValueTracker(W0 * 1.12)  # frame width
        B = ValueTracker(0.0)        # follow-tip blend
        PX = ValueTracker(0.0)       # pan x
        TS = ValueTracker(0.0)       # time at which the trace starts
        RUN = ValueTracker(0.0)      # 1 when rotation is running

        def a1():
            return L1.get_value() * np.array([np.cos(T.get_value()), np.sin(T.get_value()), 0])

        def a2():
            return L2.get_value() * np.array([np.cos(3 * T.get_value()), np.sin(3 * T.get_value()), 0])

        def tip1():
            return C + a1()

        def tip2():
            return C + a1() + a2()

        def f(s):
            return L1.get_value() * np.sin(s) + L2.get_value() * np.sin(3 * s)

        # ---- camera: a function of trackers (zoom, follow, pan), smoothed
        state = {"c": C + np.array([1.6, 0, 0])}

        def cam(m, dt):
            b = B.get_value()
            base = np.array([0.5 + PX.get_value(), 0.0, 0.0])
            tgt = (1 - b) * base + b * (tip1() + 0.15 * (tip2() - tip1()))
            k = 1 - np.exp(-dt * 4.0)
            state["c"] = state["c"] + (tgt - state["c"]) * k
            m.set_width(Z.get_value())
            m.move_to(state["c"])
        fr.move_to(state["c"]); fr.set_width(Z.get_value())
        fr.add_updater(cam)
        self.add(fr)

        # ---- time keeps flowing
        def clock(m, dt):
            if RUN.get_value() > 0.5:
                m.increment_value(dt * 1.6 * SP.get_value())
        T.add_updater(clock)
        self.add(T, SP, L1, L2, Z, B, PX, TS, RUN)

        # ---- world
        plane = NumberPlane(x_range=[-40, 40, 1], y_range=[-20, 20, 1],
                            background_line_style={"stroke_color": "#2B3A52", "stroke_width": 1.2, "stroke_opacity": 0.35},
                            axis_config={"stroke_opacity": 0}, faded_line_ratio=0).set_z_index(-5)

        circ1 = Circle(radius=R, color=BLUE, stroke_width=3).move_to(C).set_stroke(opacity=0.55)
        base_line = Line([X0 - 0.4, C[1], 0], [X0 + SPAN + 1, C[1], 0], color=DIM, stroke_width=2).set_stroke(opacity=0.6)
        ticks = VGroup(*[Line([X0 + i * 2.0, C[1] - 0.08, 0], [X0 + i * 2.0, C[1] + 0.08, 0], color=DIM, stroke_width=2) for i in range(5)])
        spine = Line([X0, C[1] - 2.0, 0], [X0, C[1] + 2.0, 0], color=DIM, stroke_width=2).set_stroke(opacity=0.5)

        def arrow_from(p, v, color, w):
            if np.linalg.norm(v) < 0.09:
                return VMobject()
            return Arrow(p, p + v, buff=0, color=color, stroke_width=w, max_tip_length_to_length_ratio=0.28,
                         max_stroke_width_to_length_ratio=9).set_z_index(4)

        arr1 = always_redraw(lambda: arrow_from(C, a1(), BLUE, 7))
        arr2 = always_redraw(lambda: arrow_from(tip1(), a2(), RED, 8))
        circ2 = always_redraw(lambda: (Circle(radius=max(L2.get_value(), 0.001), color=RED, stroke_width=2.5)
                                       .move_to(tip1()).set_stroke(opacity=0.6)) if L2.get_value() > 0.05 else VMobject())
        dot = always_redraw(lambda: Dot(tip2(), radius=0.085, color=YEL).set_z_index(6) if L1.get_value() > 0.2 else VMobject())

        def trace():
            t = T.get_value()
            umax = min(SPAN, max(0.0, (t - TS.get_value()) * K))
            if umax < 0.05 or RUN.get_value() < 0.5:
                return VMobject()
            us = np.linspace(0, umax, max(8, int(umax * 22)))
            pts = np.array([[X0 + u, C[1] + f(t - u / K), 0] for u in us])
            m = VMobject(color=YEL, stroke_width=5).set_z_index(3)
            m.set_points_smoothly(pts)
            return m

        wave = always_redraw(trace)

        def link():
            if L1.get_value() < 0.2 or RUN.get_value() < 0.5:
                return VMobject()
            p = tip2()
            return DashedLine(p, [X0, p[1], 0], color=YEL, stroke_width=2.2, dash_length=0.1).set_stroke(opacity=0.8).set_z_index(2)
        linker = always_redraw(link)
        head = always_redraw(lambda: Dot([X0, tip2()[1], 0], radius=0.08, color=YEL).set_z_index(6)
                             if (L1.get_value() > 0.2 and RUN.get_value() > 0.5) else VMobject())

        # ---- captions: rebuilt every frame from (frame position, entrance tracker),
        # so they stay glued to the screen corner while the camera zooms and pans.
        def new_caption(title, sub, t2c, bar):
            t = Text(title, font=SERIF, weight=BOLD, font_size=64, color=INK, t2c=t2c)
            sm = Text(sub, font=SANS, font_size=38, color="#C9D6E4")
            sm.next_to(t, DOWN, buff=0.2, aligned_edge=LEFT)
            txt = VGroup(t, sm)
            for m in txt:
                m.set_stroke(BG, width=5, background=True)
            panel = RoundedRectangle(corner_radius=0.18, width=txt.width + 0.9, height=txt.height + 0.6,
                                     fill_color=BG, fill_opacity=0.84, stroke_width=0).move_to(txt)
            barr = Rectangle(width=0.1, height=panel.height - 0.34, fill_color=bar, fill_opacity=1,
                             stroke_width=0).move_to(panel.get_left() + RIGHT * 0.2)
            txt.shift(RIGHT * 0.12)
            panel.set_z_index(20); barr.set_z_index(21); txt.set_z_index(22)
            g0 = VGroup(panel, barr, txt)
            g0.move_to(ORIGIN, aligned_edge=UL)
            A = ValueTracker(0.0)
            letters = list(t) 
            n = len(letters)

            def build():
                a = A.get_value()
                if a < 0.003:
                    return VMobject()
                g = g0.copy()
                pn, br, tx = g
                pn.set_fill(BG, opacity=0.84 * min(1, a * 2.5))
                pn.shift(RIGHT * 0.5 * (1 - a))
                br.stretch_to_fit_height(max(0.01, br.height * min(1, a * 1.8)), about_edge=UP)
                br.align_to(pn, UP).shift(DOWN * 0.17)
                for i, c in enumerate(tx[0]):
                    ai = float(np.clip(a * (1 + 0.1 * n) - 0.1 * i - 0.25, 0, 1))
                    c.set_opacity(ai)
                    c.shift(DOWN * 0.22 * (1 - ai))
                tx[1].set_opacity(float(np.clip(a * 2 - 0.9, 0, 1)))
                tx[1].shift(DOWN * 0.15 * (1 - np.clip(a * 2 - 0.9, 0, 1)))
                sc = fr.width / W0
                g.scale(sc, about_point=ORIGIN)
                g.shift(fr.get_corner(UL) + np.array([0.55 * sc, -0.5 * sc, 0]))
                return g
            mob = always_redraw(build)
            self.add(A, mob)
            return A

        cap = {"A": None}

        def show_caption(title, sub, t2c, bar, rt=0.9):
            """returns animations; the old caption retracts first (played inline, 0.3 s)."""
            if cap["A"] is not None:
                self.play(cap["A"].animate.set_value(0), run_time=0.3, rate_func=linear)
            A = new_caption(title, sub, t2c, bar)
            cap["A"] = A
            return [A.animate(run_time=rt, rate_func=linear).set_value(1)]

        def play_caption(title, sub, t2c, bar, other=(), rt=0.9):
            anims = show_caption(title, sub, t2c, bar, rt)
            self.play(*anims, *other, run_time=rt)

        # ---------------- Act 0: establish (0 -> 1.3 s)
        self.add(plane)
        play_caption("一根箭头，转圈", "它的高度，画出一条正弦波", {"一根箭头": BLUE}, BLUE,
                     other=[Create(circ1, run_time=1.0), Create(base_line), FadeIn(ticks, lag_ratio=0.2), Create(spine),
                            Z.animate.set_value(W0), FadeIn(plane)], rt=1.1)

        # ---------------- Act 1: arrow 1 grows and the trace starts (1.1 -> 5.0)
        self.add(arr1, arr2, circ2, wave, linker, dot, head)
        RUN.set_value(1.0)
        TS.set_value(T.get_value())
        self.play(L1.animate.set_value(R), run_time=0.9, rate_func=smooth)
        TS.set_value(T.get_value())
        self.wait(2.2)

        # ---------------- Act 2: slow down, zoom in on the tip, grow arrow 2 (5.0 -> 9.0)
        anims = show_caption("再接一根", "更短，转得快三倍", {"再接一根": RED}, RED, 0.8)
        self.play(*anims, SP.animate.set_value(0.12), Z.animate.set_value(6.4), B.animate.set_value(1.0),
                  run_time=1.3, rate_func=smooth)
        self.play(L2.animate.set_value(0.8), run_time=1.3, rate_func=smooth)
        self.wait(0.4)
        self.play(SP.animate.set_value(1.0), Z.animate.set_value(W0), B.animate.set_value(0.0), PX.animate.set_value(0.1),
                  run_time=1.4, rate_func=smooth)

        # ---------------- Act 3: the sum becomes a new curve (9.0 -> 14)
        anims = show_caption("首尾相接，叠出新曲线", "黄点 = 两根箭头相加的终点", {"新曲线": YEL}, YEL, 0.8)
        self.play(*anims, PX.animate.set_value(0.2), Z.animate.set_value(W0 * 1.12), run_time=2.2, rate_func=smooth)
        anims = show_caption("再叠几根，画出任何形状", "每根只是一个简单的圆周运动", {"任何形状": GREEN}, GREEN, 0.8)
        self.play(*anims, PX.animate.set_value(0.0), Z.animate.set_value(W0 * 1.04), run_time=2.0, rate_func=smooth)
        self.wait(0.8)
        print("TOTAL", self.renderer.time)
