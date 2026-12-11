// Worked out by this package's own checker (src/work), from the kinds' own examples. Regenerate with
// `node scripts/worked-examples.mjs` after a kind's rules change.
export const WORKED_EXAMPLES: Record<'keypad' | 'build-from-tiles', unknown> = {
  "keypad": {
    "prompt": "A school orders 12 boxes of pencils, with 18 pencils in each box. How many pencils is that?",
    "sameAs": "12 \\times 18",
    "form": "number",
    "mistakes": [
      {
        "entry": "30",
        "say": "That adds the boxes and the pencils. Each of the 12 boxes holds 18."
      }
    ],
    "whyRight": "$12 \\times 18 = 216$.",
    "worked": {
      "target": [
        "1",
        "2",
        "×",
        "1",
        "8"
      ],
      "shown": [
        "2",
        "1",
        "6"
      ],
      "letters": [],
      "pad": "numbers"
    }
  },
  "build-from-tiles": {
    "prompt": "Multiply out the bracket. Put a tile in each space so both sides are equal.",
    "line": "3(x + 4) = ? x + ?",
    "tiles": [
      "3",
      "4",
      "7",
      "12",
      "1"
    ],
    "copies": "one",
    "mistakes": [
      {
        "tiles": [
          "3",
          "4"
        ],
        "say": "The 3 outside multiplies both parts of the bracket: the $x$ and the 4."
      },
      {
        "tiles": [
          "3",
          "7"
        ],
        "say": "That adds 3 and 4. The 3 outside multiplies the 4."
      }
    ],
    "whyRight": "$3 \\times x$ is $3x$, and $3 \\times 4$ is $12$.",
    "worked": {
      "table": {
        "0.1": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "7"
        },
        "0.2": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "10"
        },
        "0.3": {
          "is": "right"
        },
        "0.4": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "4"
        },
        "1.0": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "7"
        },
        "1.2": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "11"
        },
        "1.3": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "16"
        },
        "1.4": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "5"
        },
        "2.0": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "10"
        },
        "2.1": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "11"
        },
        "2.3": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "19"
        },
        "2.4": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "8"
        },
        "3.0": {
          "is": "wrong",
          "at": {
            "x": "2"
          },
          "left": "18",
          "right": "27"
        },
        "3.1": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "16"
        },
        "3.2": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "19"
        },
        "3.4": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "13"
        },
        "4.0": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "4"
        },
        "4.1": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "5"
        },
        "4.2": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "8"
        },
        "4.3": {
          "is": "wrong",
          "at": {
            "x": "1"
          },
          "left": "15",
          "right": "13"
        }
      },
      "right": [
        "0.3"
      ]
    }
  }
}