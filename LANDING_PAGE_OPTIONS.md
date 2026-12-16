# Landing Page Design Options

> **Claims (TRZ-369, 7 Nov 2026).** The public pages may state only what the repository can evidence.
> The figures and testimonials these options used to carry (customer, shipment and country counts,
> 99.9 % uptime, named testimonials) have been replaced. Before copying an option over `page.tsx`, read
> `apps/web/app/(marketing)/CLAIMS.md`; `app/(marketing)/__tests__/claims.test.ts` fails on an
> unlisted certification, uptime figure or count.

I've created 3 completely different landing page designs for Trizel. Each has a unique style and approach:

---

## 🎯 OPTION 1: MINIMALIST TECH
**File**: `page-option1.tsx`

### Style
- **Apple-inspired** clean design
- **Premium white space** and refined typography
- **Subtle animations** and elegant interactions
- **Monochromatic** with accent colors

### Key Features
- Ultra-clean hero with massive typography
- Floating dashboard image with subtle shadow
- Minimalist stats cards
- Clean feature grid with icons
- Single large testimonial quote
- Professional, understated elegance

### Best For
- **Enterprise clients** who value sophistication
- Companies that want to appear **established and trustworthy**
- Audiences who appreciate **refined, premium design**

### Color Scheme
- White/Gray backgrounds
- Black text with subtle gray accents
- Minimal use of color for emphasis

---

## 🚀 OPTION 2: BOLD GRADIENT
**File**: `page-option2.tsx`

### Style
- **Vibrant and energetic** design
- **Strong gradients** (purple, pink, cyan, yellow)
- **High visual impact** with mesh backgrounds
- **Modern and exciting**

### Key Features
- Bold gradient hero with animated mesh background
- Vibrant stat cards with colorful gradients
- Gradient-powered feature cards
- Bold testimonials on gradient background
- Eye-catching CTAs with gradient buttons
- Social proof with avatar clusters

### Best For
- **Startups and growth companies** who want to stand out
- Audiences who respond to **bold, energetic design**
- Companies targeting **younger, tech-savvy** users

### Color Scheme
- Purple/Pink/Cyan/Yellow gradients
- White text on colored backgrounds
- High contrast and vibrant

---

## ⚡ OPTION 3: DARK FUTURISTIC
**File**: `page-option3.tsx`

### Style
- **Cyberpunk/sci-fi inspired**
- **Dark theme** with neon accents (cyan, purple, pink)
- **Tech-forward** with grid backgrounds
- **Cutting-edge aesthetics**

### Key Features
- Grid background with neon glow effects
- Terminal-style dashboard window
- Monospace font for tech feel
- Neon-bordered cards with glow effects
- System status indicators
- "Hacker terminal" testimonial style
- Futuristic language ("INITIALIZE", "QUANTUM QUOTES")

### Best For
- Companies positioning as **innovative and cutting-edge**
- Tech-forward audiences who appreciate **bold design**
- Brands that want to convey **next-generation** technology

### Color Scheme
- Black background
- Cyan/Purple/Pink neon accents
- High-tech grid patterns
- Glowing borders and effects

---

## 📊 Quick Comparison

| Feature | Option 1 | Option 2 | Option 3 |
|---------|----------|----------|----------|
| **Vibe** | Professional & Clean | Energetic & Bold | Futuristic & Tech |
| **Target** | Enterprise | Growth/Startup | Tech-Forward |
| **Colors** | Minimal | Vibrant Gradients | Dark + Neon |
| **Typography** | Refined | Bold | Monospace/Tech |
| **Animations** | Subtle | Medium | Dynamic |
| **Visual Impact** | Low-Medium | High | Very High |
| **Professionalism** | Very High | High | Medium-High |
| **Uniqueness** | Medium | High | Very High |

---

## 💡 Recommendations

### Choose Option 1 if you want:
- Maximum professionalism and trust
- Appeal to enterprise clients
- Timeless, elegant design
- Focus on content over decoration

### Choose Option 2 if you want:
- Stand out from competitors
- Energetic, modern feel
- Appeal to growth-stage companies
- High visual impact

### Choose Option 3 if you want:
- Position as cutting-edge innovator
- Appeal to tech-savvy audiences
- Create memorable brand impression
- Differentiate dramatically from traditional logistics

---

## 🔄 How to Test

1. Rename your current `page.tsx` to `page-backup.tsx`
2. Copy the option you want to test to `page.tsx`
3. Restart your dev server
4. View at `http://localhost:3000`

Example:
```bash
# To test Option 2
cp page-option2.tsx page.tsx
pnpm dev
```

---

## 🎨 Next Steps

After choosing your preferred option, we can:
1. **Refine** the chosen design further
2. **Customize** colors to match your brand
3. **Add** more sections or features
4. **Optimize** for performance and animations
5. **Implement** the other pages to match

Let me know which option resonates with you, or if you'd like me to create hybrid combinations!