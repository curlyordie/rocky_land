export const artStyles = {
  ukiyo: {
    name:'Ukiyo-e', slug:'Ukiyo-e',
    question:'How does ukiyo-e suggest depth with flat shapes?',
    note:'Ukiyo-e prints group areas of color and use firm outlines. Overlap and scale can carry depth without modeled shading.',
    exercise:'Overlap a close shoreline, a middle-distance boat, and the far ridge. Keep each color area flat.',
    reflection:'The near reeds did more for distance than shading. I want to see how much I can leave out next time.',
    nextExercise:'Compare the depth with fewer outlines and more overlapping shapes.', revision:'I can drop the outlines from the far shore. The close reeds tell me where I am.',
    leads:[
      ['Color woodcut','Woodcut','How does printing in separate blocks change the choice of colors?','A color woodcut can be printed from multiple blocks, with careful registration aligning the impressions.'],
      ['Negative space','Negative_space','Can the unprinted space move the eye across the composition?','Negative space is the area around and between the subjects of an image; it can be an active element of the composition.']
    ]
  },
  bauhaus: {
    name:'Bauhaus', slug:'Bauhaus',
    question:'How can simple forms carry the structure of a place?',
    note:'The Bauhaus brought craft and design together. Its workshops explored how basic forms, materials, and colors could work as deliberate systems.',
    exercise:'Reduce the pier to a sequence of rectangles. Break its rhythm with the circle of a lamp and a diagonal oar.',
    reflection:'The odd shape only reads as odd once the repeats establish a rhythm. Next time I’ll move the break toward the edge.',
    nextExercise:'Keep the repeated forms evenly spaced. Move the big circle across the rhythm.', revision:'The circle pulled harder against all those repeats. I moved it until the page felt balanced.',
    leads:[
      ['Geometric abstraction','Geometric_abstraction','What remains when the subject is reduced to basic forms?','Geometric abstraction can organize a composition around shapes and relationships without detailed depiction.'],
      ['Visual rhythm','Rhythm_(visual_art)','What makes a repeated shape look like it is moving?','Repetition, interval, and variation can create a sense of rhythm in a visual composition.']
    ]
  },
  chiaroscuro: {
    name:'Chiaroscuro', slug:'Chiaroscuro',
    question:'How can one light source determine where the viewer looks?',
    note:'Chiaroscuro uses the relationship between light and dark to give objects volume or to organize the composition.',
    exercise:'Let the ward fall into shadow. Use one lamp to reveal the boat, then reserve the brightest marks for the edge closest to it.',
    reflection:'When I lit every post, the scene went flat. One bright edge on the boat made the shadows feel deeper.',
    nextExercise:'Group the brightest strokes just around the subject, then test how few marks still read.', revision:'The faint strokes draw me in before I land on the bright edge. I needed less light than I thought.',
    leads:[
      ['Tenebrism','Tenebrism','How far can the surrounding shadows go before the scene disappears?','Tenebrism uses deep shadow and selective illumination to create dramatic contrast.'],
      ['Value in color theory','Lightness','How can lightness guide attention even when the hue changes?','Lightness describes a perceived relative amount of light, which is distinct from a color’s hue.']
    ]
  },
  pointillism: {
    name:'Pointillism', slug:'Pointillism',
    question:'What happens when color is mixed by the eye?',
    note:'Pointillism applies small distinct dots of color. From farther away, nearby colors can blend perceptually.',
    exercise:'Use small marks in neighboring colors for the lake. Make the lamp reflection with alternating warm and cool dots.',
    reflection:'The reflection looks more alive with alternating colors. I’d leave more distance between dots near the viewer next time.',
    nextExercise:'Space warm and cool dots farther apart in the foreground, then step back from the wall.', revision:'The small dots blend from across the room. The larger ones pull the foreground toward me.',
    leads:[
      ['Divisionism','Divisionism','How does separating colors change a reflected light?','Divisionism places separate touches of color next to one another rather than mixing all of them on the palette.'],
      ['Simultaneous contrast','Contrast_effect','How does the color next to a mark change the color I see?','In simultaneous contrast, the appearance of a color can change in relation to surrounding colors.']
    ]
  },
  charcoal: {
    name:'Charcoal', slug:'Charcoal_(art)',
    question:'What can I show with only charcoal and the paper underneath?',
    note:'Charcoal can make broad rubbed shadows, fine lines and marks lifted with an eraser.',
    exercise:'Leave the paper bare where the light hits. Let hatching carry the edges inside the shadow.',
    reflection:'The marks look heavier where they bunch up. I stopped trying to draw every edge.',
    nextExercise:'Let the shadow break up where it meets the paper.',
    revision:'I can take out a few lines and still see the shape.',
    leads:[['Hatching','Hatching','How do overlapping marks build tone?','Closely spaced lines create a darker area than widely spaced ones.']]
  },
  watercolor: {
    name:'Watercolor wash', slug:'Watercolor_painting',
    question:'How does light show through a wash of pigment?',
    note:'Watercolor often relies on transparent washes and on the unpainted paper for light areas.',
    exercise:'Use broad pale washes and keep islands of paper untouched.',
    reflection:'The pale edge reads better where I left the paper showing.',
    nextExercise:'Build a second wash over part of the first.',
    revision:'I let one edge bleed farther and left the other sharp.',
    leads:[['Wash','Wash_(visual_arts)','How thin can the pigment be before the shape disappears?','A wash uses diluted pigment to lay in a broad area of tone.']]
  },
  impasto: {
    name:'Oil impasto', slug:'Impasto',
    question:'How can a thick brush mark describe form without an outline?',
    note:'Impasto leaves paint thick enough that the marks of a brush or palette knife remain visible.',
    exercise:'Build the scene from broad dragged marks. Reserve thick, bright ridges for the lit surface.',
    reflection:'The brush direction did more work than the outline.',
    nextExercise:'Turn the brush with the surface and compare the light.',
    revision:'The light catches where the short strokes cut against the long ones.',
    leads:[['Palette knife','Palette_knife','What kind of edge can a knife leave in paint?','Artists use a palette knife to mix or apply thick paint.']]
  }

};

export function artStudyFor(motif) {
  const open=/^painting-open-(\d+)(?:~(\d+))?:(.+)$/.exec(motif ?? '');
  if (open) return {style:open[3],revision:Number(open[1]), ...(open[2] ? {previousSlot:Number(open[2])} : {})};
  const match=/^(?:study|painting)-([a-z]+)-(\d+)(?:~(\d+))?$/.exec(motif ?? '');
  return match && Object.hasOwn(artStyles,match[1]) ? {style:artStyles[match[1]].name, revision:Number(match[2]), ...(match[3] ? {previousSlot:Number(match[3])} : {})} : null;
}

export function techniqueFromTitle(title) {
  const text=String(title ?? '').toLowerCase();
  const terms={ukiyo:/ukiyo.e|color woodcut/,bauhaus:/bauhaus/,chiaroscuro:/chiaroscuro|tenebrism/,
    pointillism:/pointillism|divisionism/,charcoal:/charcoal.*(?:art|drawing)/,
    watercolor:/watercolou?r/,impasto:/impasto/};
  return Object.keys(terms).find(key=>terms[key].test(text));
}
