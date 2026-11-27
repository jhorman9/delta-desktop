const CertificateQr = (() => {
  const mods = {
    "./QR8bitByte": function (module, require) {
      var QRMode = require("./QRMode");

      function QR8bitByte(data) {
        this.mode = QRMode.MODE_8BIT_BYTE;
        this.data = data;
      }

      QR8bitByte.prototype = {
        getLength: function () {
          return this.data.length;
        },

        write: function (buffer) {
          for (var i = 0; i < this.data.length; i++) {
            // not JIS ...
            buffer.put(this.data.charCodeAt(i), 8);
          }
        },
      };

      module.exports = QR8bitByte;
    },
    "./QRBitBuffer": function (module, require) {
      function QRBitBuffer() {
        this.buffer = [];
        this.length = 0;
      }

      QRBitBuffer.prototype = {
        get: function (index) {
          var bufIndex = Math.floor(index / 8);
          return ((this.buffer[bufIndex] >>> (7 - (index % 8))) & 1) == 1;
        },

        put: function (num, length) {
          for (var i = 0; i < length; i++) {
            this.putBit(((num >>> (length - i - 1)) & 1) == 1);
          }
        },

        getLengthInBits: function () {
          return this.length;
        },

        putBit: function (bit) {
          var bufIndex = Math.floor(this.length / 8);
          if (this.buffer.length <= bufIndex) {
            this.buffer.push(0);
          }

          if (bit) {
            this.buffer[bufIndex] |= 0x80 >>> (this.length % 8);
          }

          this.length++;
        },
      };

      module.exports = QRBitBuffer;
    },
    "./QRErrorCorrectLevel": function (module, require) {
      module.exports = {
        L: 1,
        M: 0,
        Q: 3,
        H: 2,
      };
    },
    "./QRMaskPattern": function (module, require) {
      module.exports = {
        PATTERN000: 0,
        PATTERN001: 1,
        PATTERN010: 2,
        PATTERN011: 3,
        PATTERN100: 4,
        PATTERN101: 5,
        PATTERN110: 6,
        PATTERN111: 7,
      };
    },
    "./QRMath": function (module, require) {
      var QRMath = {
        glog: function (n) {
          if (n < 1) {
            throw new Error("glog(" + n + ")");
          }

          return QRMath.LOG_TABLE[n];
        },

        gexp: function (n) {
          while (n < 0) {
            n += 255;
          }

          while (n >= 256) {
            n -= 255;
          }

          return QRMath.EXP_TABLE[n];
        },

        EXP_TABLE: new Array(256),

        LOG_TABLE: new Array(256),
      };

      for (var i = 0; i < 8; i++) {
        QRMath.EXP_TABLE[i] = 1 << i;
      }
      for (var i = 8; i < 256; i++) {
        QRMath.EXP_TABLE[i] =
          QRMath.EXP_TABLE[i - 4] ^
          QRMath.EXP_TABLE[i - 5] ^
          QRMath.EXP_TABLE[i - 6] ^
          QRMath.EXP_TABLE[i - 8];
      }
      for (var i = 0; i < 255; i++) {
        QRMath.LOG_TABLE[QRMath.EXP_TABLE[i]] = i;
      }

      module.exports = QRMath;
    },
    "./QRMode": function (module, require) {
      module.exports = {
        MODE_NUMBER: 1 << 0,
        MODE_ALPHA_NUM: 1 << 1,
        MODE_8BIT_BYTE: 1 << 2,
        MODE_KANJI: 1 << 3,
      };
    },
    "./QRPolynomial": function (module, require) {
      var QRMath = require("./QRMath");

      function QRPolynomial(num, shift) {
        if (num.length === undefined) {
          throw new Error(num.length + "/" + shift);
        }

        var offset = 0;

        while (offset < num.length && num[offset] === 0) {
          offset++;
        }

        this.num = new Array(num.length - offset + shift);
        for (var i = 0; i < num.length - offset; i++) {
          this.num[i] = num[i + offset];
        }
      }

      QRPolynomial.prototype = {
        get: function (index) {
          return this.num[index];
        },

        getLength: function () {
          return this.num.length;
        },

        multiply: function (e) {
          var num = new Array(this.getLength() + e.getLength() - 1);

          for (var i = 0; i < this.getLength(); i++) {
            for (var j = 0; j < e.getLength(); j++) {
              num[i + j] ^= QRMath.gexp(
                QRMath.glog(this.get(i)) + QRMath.glog(e.get(j)),
              );
            }
          }

          return new QRPolynomial(num, 0);
        },

        mod: function (e) {
          if (this.getLength() - e.getLength() < 0) {
            return this;
          }

          var ratio = QRMath.glog(this.get(0)) - QRMath.glog(e.get(0));

          var num = new Array(this.getLength());

          for (var i = 0; i < this.getLength(); i++) {
            num[i] = this.get(i);
          }

          for (var x = 0; x < e.getLength(); x++) {
            num[x] ^= QRMath.gexp(QRMath.glog(e.get(x)) + ratio);
          }

          // recursive call
          return new QRPolynomial(num, 0).mod(e);
        },
      };

      module.exports = QRPolynomial;
    },
    "./QRRSBlock": function (module, require) {
      var QRErrorCorrectLevel = require("./QRErrorCorrectLevel");

      function QRRSBlock(totalCount, dataCount) {
        this.totalCount = totalCount;
        this.dataCount = dataCount;
      }

      QRRSBlock.RS_BLOCK_TABLE = [
        // L
        // M
        // Q
        // H

        // 1
        [1, 26, 19],
        [1, 26, 16],
        [1, 26, 13],
        [1, 26, 9],

        // 2
        [1, 44, 34],
        [1, 44, 28],
        [1, 44, 22],
        [1, 44, 16],

        // 3
        [1, 70, 55],
        [1, 70, 44],
        [2, 35, 17],
        [2, 35, 13],

        // 4
        [1, 100, 80],
        [2, 50, 32],
        [2, 50, 24],
        [4, 25, 9],

        // 5
        [1, 134, 108],
        [2, 67, 43],
        [2, 33, 15, 2, 34, 16],
        [2, 33, 11, 2, 34, 12],

        // 6
        [2, 86, 68],
        [4, 43, 27],
        [4, 43, 19],
        [4, 43, 15],

        // 7
        [2, 98, 78],
        [4, 49, 31],
        [2, 32, 14, 4, 33, 15],
        [4, 39, 13, 1, 40, 14],

        // 8
        [2, 121, 97],
        [2, 60, 38, 2, 61, 39],
        [4, 40, 18, 2, 41, 19],
        [4, 40, 14, 2, 41, 15],

        // 9
        [2, 146, 116],
        [3, 58, 36, 2, 59, 37],
        [4, 36, 16, 4, 37, 17],
        [4, 36, 12, 4, 37, 13],

        // 10
        [2, 86, 68, 2, 87, 69],
        [4, 69, 43, 1, 70, 44],
        [6, 43, 19, 2, 44, 20],
        [6, 43, 15, 2, 44, 16],

        // 11
        [4, 101, 81],
        [1, 80, 50, 4, 81, 51],
        [4, 50, 22, 4, 51, 23],
        [3, 36, 12, 8, 37, 13],

        // 12
        [2, 116, 92, 2, 117, 93],
        [6, 58, 36, 2, 59, 37],
        [4, 46, 20, 6, 47, 21],
        [7, 42, 14, 4, 43, 15],

        // 13
        [4, 133, 107],
        [8, 59, 37, 1, 60, 38],
        [8, 44, 20, 4, 45, 21],
        [12, 33, 11, 4, 34, 12],

        // 14
        [3, 145, 115, 1, 146, 116],
        [4, 64, 40, 5, 65, 41],
        [11, 36, 16, 5, 37, 17],
        [11, 36, 12, 5, 37, 13],

        // 15
        [5, 109, 87, 1, 110, 88],
        [5, 65, 41, 5, 66, 42],
        [5, 54, 24, 7, 55, 25],
        [11, 36, 12],

        // 16
        [5, 122, 98, 1, 123, 99],
        [7, 73, 45, 3, 74, 46],
        [15, 43, 19, 2, 44, 20],
        [3, 45, 15, 13, 46, 16],

        // 17
        [1, 135, 107, 5, 136, 108],
        [10, 74, 46, 1, 75, 47],
        [1, 50, 22, 15, 51, 23],
        [2, 42, 14, 17, 43, 15],

        // 18
        [5, 150, 120, 1, 151, 121],
        [9, 69, 43, 4, 70, 44],
        [17, 50, 22, 1, 51, 23],
        [2, 42, 14, 19, 43, 15],

        // 19
        [3, 141, 113, 4, 142, 114],
        [3, 70, 44, 11, 71, 45],
        [17, 47, 21, 4, 48, 22],
        [9, 39, 13, 16, 40, 14],

        // 20
        [3, 135, 107, 5, 136, 108],
        [3, 67, 41, 13, 68, 42],
        [15, 54, 24, 5, 55, 25],
        [15, 43, 15, 10, 44, 16],

        // 21
        [4, 144, 116, 4, 145, 117],
        [17, 68, 42],
        [17, 50, 22, 6, 51, 23],
        [19, 46, 16, 6, 47, 17],

        // 22
        [2, 139, 111, 7, 140, 112],
        [17, 74, 46],
        [7, 54, 24, 16, 55, 25],
        [34, 37, 13],

        // 23
        [4, 151, 121, 5, 152, 122],
        [4, 75, 47, 14, 76, 48],
        [11, 54, 24, 14, 55, 25],
        [16, 45, 15, 14, 46, 16],

        // 24
        [6, 147, 117, 4, 148, 118],
        [6, 73, 45, 14, 74, 46],
        [11, 54, 24, 16, 55, 25],
        [30, 46, 16, 2, 47, 17],

        // 25
        [8, 132, 106, 4, 133, 107],
        [8, 75, 47, 13, 76, 48],
        [7, 54, 24, 22, 55, 25],
        [22, 45, 15, 13, 46, 16],

        // 26
        [10, 142, 114, 2, 143, 115],
        [19, 74, 46, 4, 75, 47],
        [28, 50, 22, 6, 51, 23],
        [33, 46, 16, 4, 47, 17],

        // 27
        [8, 152, 122, 4, 153, 123],
        [22, 73, 45, 3, 74, 46],
        [8, 53, 23, 26, 54, 24],
        [12, 45, 15, 28, 46, 16],

        // 28
        [3, 147, 117, 10, 148, 118],
        [3, 73, 45, 23, 74, 46],
        [4, 54, 24, 31, 55, 25],
        [11, 45, 15, 31, 46, 16],

        // 29
        [7, 146, 116, 7, 147, 117],
        [21, 73, 45, 7, 74, 46],
        [1, 53, 23, 37, 54, 24],
        [19, 45, 15, 26, 46, 16],

        // 30
        [5, 145, 115, 10, 146, 116],
        [19, 75, 47, 10, 76, 48],
        [15, 54, 24, 25, 55, 25],
        [23, 45, 15, 25, 46, 16],

        // 31
        [13, 145, 115, 3, 146, 116],
        [2, 74, 46, 29, 75, 47],
        [42, 54, 24, 1, 55, 25],
        [23, 45, 15, 28, 46, 16],

        // 32
        [17, 145, 115],
        [10, 74, 46, 23, 75, 47],
        [10, 54, 24, 35, 55, 25],
        [19, 45, 15, 35, 46, 16],

        // 33
        [17, 145, 115, 1, 146, 116],
        [14, 74, 46, 21, 75, 47],
        [29, 54, 24, 19, 55, 25],
        [11, 45, 15, 46, 46, 16],

        // 34
        [13, 145, 115, 6, 146, 116],
        [14, 74, 46, 23, 75, 47],
        [44, 54, 24, 7, 55, 25],
        [59, 46, 16, 1, 47, 17],

        // 35
        [12, 151, 121, 7, 152, 122],
        [12, 75, 47, 26, 76, 48],
        [39, 54, 24, 14, 55, 25],
        [22, 45, 15, 41, 46, 16],

        // 36
        [6, 151, 121, 14, 152, 122],
        [6, 75, 47, 34, 76, 48],
        [46, 54, 24, 10, 55, 25],
        [2, 45, 15, 64, 46, 16],

        // 37
        [17, 152, 122, 4, 153, 123],
        [29, 74, 46, 14, 75, 47],
        [49, 54, 24, 10, 55, 25],
        [24, 45, 15, 46, 46, 16],

        // 38
        [4, 152, 122, 18, 153, 123],
        [13, 74, 46, 32, 75, 47],
        [48, 54, 24, 14, 55, 25],
        [42, 45, 15, 32, 46, 16],

        // 39
        [20, 147, 117, 4, 148, 118],
        [40, 75, 47, 7, 76, 48],
        [43, 54, 24, 22, 55, 25],
        [10, 45, 15, 67, 46, 16],

        // 40
        [19, 148, 118, 6, 149, 119],
        [18, 75, 47, 31, 76, 48],
        [34, 54, 24, 34, 55, 25],
        [20, 45, 15, 61, 46, 16],
      ];

      QRRSBlock.getRSBlocks = function (typeNumber, errorCorrectLevel) {
        var rsBlock = QRRSBlock.getRsBlockTable(
          typeNumber,
          errorCorrectLevel,
        );

        if (rsBlock === undefined) {
          throw new Error(
            "bad rs block @ typeNumber:" +
              typeNumber +
              "/errorCorrectLevel:" +
              errorCorrectLevel,
          );
        }

        var length = rsBlock.length / 3;

        var list = [];

        for (var i = 0; i < length; i++) {
          var count = rsBlock[i * 3 + 0];
          var totalCount = rsBlock[i * 3 + 1];
          var dataCount = rsBlock[i * 3 + 2];

          for (var j = 0; j < count; j++) {
            list.push(new QRRSBlock(totalCount, dataCount));
          }
        }

        return list;
      };

      QRRSBlock.getRsBlockTable = function (
        typeNumber,
        errorCorrectLevel,
      ) {
        switch (errorCorrectLevel) {
          case QRErrorCorrectLevel.L:
            return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
          case QRErrorCorrectLevel.M:
            return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
          case QRErrorCorrectLevel.Q:
            return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
          case QRErrorCorrectLevel.H:
            return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
          default:
            return undefined;
        }
      };

      module.exports = QRRSBlock;
    },
    "./QRUtil": function (module, require) {
      var QRMode = require("./QRMode");
      var QRPolynomial = require("./QRPolynomial");
      var QRMath = require("./QRMath");
      var QRMaskPattern = require("./QRMaskPattern");

      var QRUtil = {
        PATTERN_POSITION_TABLE: [
          [],
          [6, 18],
          [6, 22],
          [6, 26],
          [6, 30],
          [6, 34],
          [6, 22, 38],
          [6, 24, 42],
          [6, 26, 46],
          [6, 28, 50],
          [6, 30, 54],
          [6, 32, 58],
          [6, 34, 62],
          [6, 26, 46, 66],
          [6, 26, 48, 70],
          [6, 26, 50, 74],
          [6, 30, 54, 78],
          [6, 30, 56, 82],
          [6, 30, 58, 86],
          [6, 34, 62, 90],
          [6, 28, 50, 72, 94],
          [6, 26, 50, 74, 98],
          [6, 30, 54, 78, 102],
          [6, 28, 54, 80, 106],
          [6, 32, 58, 84, 110],
          [6, 30, 58, 86, 114],
          [6, 34, 62, 90, 118],
          [6, 26, 50, 74, 98, 122],
          [6, 30, 54, 78, 102, 126],
          [6, 26, 52, 78, 104, 130],
          [6, 30, 56, 82, 108, 134],
          [6, 34, 60, 86, 112, 138],
          [6, 30, 58, 86, 114, 142],
          [6, 34, 62, 90, 118, 146],
          [6, 30, 54, 78, 102, 126, 150],
          [6, 24, 50, 76, 102, 128, 154],
          [6, 28, 54, 80, 106, 132, 158],
          [6, 32, 58, 84, 110, 136, 162],
          [6, 26, 54, 82, 110, 138, 166],
          [6, 30, 58, 86, 114, 142, 170],
        ],

        G15:
          (1 << 10) |
          (1 << 8) |
          (1 << 5) |
          (1 << 4) |
          (1 << 2) |
          (1 << 1) |
          (1 << 0),
        G18:
          (1 << 12) |
          (1 << 11) |
          (1 << 10) |
          (1 << 9) |
          (1 << 8) |
          (1 << 5) |
          (1 << 2) |
          (1 << 0),
        G15_MASK: (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1),

        getBCHTypeInfo: function (data) {
          var d = data << 10;
          while (
            QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >=
            0
          ) {
            d ^=
              QRUtil.G15 <<
              (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15));
          }
          return ((data << 10) | d) ^ QRUtil.G15_MASK;
        },

        getBCHTypeNumber: function (data) {
          var d = data << 12;
          while (
            QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >=
            0
          ) {
            d ^=
              QRUtil.G18 <<
              (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18));
          }
          return (data << 12) | d;
        },

        getBCHDigit: function (data) {
          var digit = 0;

          while (data !== 0) {
            digit++;
            data >>>= 1;
          }

          return digit;
        },

        getPatternPosition: function (typeNumber) {
          return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
        },

        getMask: function (maskPattern, i, j) {
          switch (maskPattern) {
            case QRMaskPattern.PATTERN000:
              return (i + j) % 2 === 0;
            case QRMaskPattern.PATTERN001:
              return i % 2 === 0;
            case QRMaskPattern.PATTERN010:
              return j % 3 === 0;
            case QRMaskPattern.PATTERN011:
              return (i + j) % 3 === 0;
            case QRMaskPattern.PATTERN100:
              return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
            case QRMaskPattern.PATTERN101:
              return ((i * j) % 2) + ((i * j) % 3) === 0;
            case QRMaskPattern.PATTERN110:
              return (((i * j) % 2) + ((i * j) % 3)) % 2 === 0;
            case QRMaskPattern.PATTERN111:
              return (((i * j) % 3) + ((i + j) % 2)) % 2 === 0;

            default:
              throw new Error("bad maskPattern:" + maskPattern);
          }
        },

        getErrorCorrectPolynomial: function (errorCorrectLength) {
          var a = new QRPolynomial([1], 0);

          for (var i = 0; i < errorCorrectLength; i++) {
            a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0));
          }

          return a;
        },

        getLengthInBits: function (mode, type) {
          if (1 <= type && type < 10) {
            // 1 - 9

            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 10;
              case QRMode.MODE_ALPHA_NUM:
                return 9;
              case QRMode.MODE_8BIT_BYTE:
                return 8;
              case QRMode.MODE_KANJI:
                return 8;
              default:
                throw new Error("mode:" + mode);
            }
          } else if (type < 27) {
            // 10 - 26

            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 12;
              case QRMode.MODE_ALPHA_NUM:
                return 11;
              case QRMode.MODE_8BIT_BYTE:
                return 16;
              case QRMode.MODE_KANJI:
                return 10;
              default:
                throw new Error("mode:" + mode);
            }
          } else if (type < 41) {
            // 27 - 40

            switch (mode) {
              case QRMode.MODE_NUMBER:
                return 14;
              case QRMode.MODE_ALPHA_NUM:
                return 13;
              case QRMode.MODE_8BIT_BYTE:
                return 16;
              case QRMode.MODE_KANJI:
                return 12;
              default:
                throw new Error("mode:" + mode);
            }
          } else {
            throw new Error("type:" + type);
          }
        },

        getLostPoint: function (qrCode) {
          var moduleCount = qrCode.getModuleCount();
          var lostPoint = 0;
          var row = 0;
          var col = 0;

          // LEVEL1

          for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount; col++) {
              var sameCount = 0;
              var dark = qrCode.isDark(row, col);

              for (var r = -1; r <= 1; r++) {
                if (row + r < 0 || moduleCount <= row + r) {
                  continue;
                }

                for (var c = -1; c <= 1; c++) {
                  if (col + c < 0 || moduleCount <= col + c) {
                    continue;
                  }

                  if (r === 0 && c === 0) {
                    continue;
                  }

                  if (dark === qrCode.isDark(row + r, col + c)) {
                    sameCount++;
                  }
                }
              }

              if (sameCount > 5) {
                lostPoint += 3 + sameCount - 5;
              }
            }
          }

          // LEVEL2

          for (row = 0; row < moduleCount - 1; row++) {
            for (col = 0; col < moduleCount - 1; col++) {
              var count = 0;
              if (qrCode.isDark(row, col)) count++;
              if (qrCode.isDark(row + 1, col)) count++;
              if (qrCode.isDark(row, col + 1)) count++;
              if (qrCode.isDark(row + 1, col + 1)) count++;
              if (count === 0 || count === 4) {
                lostPoint += 3;
              }
            }
          }

          // LEVEL3

          for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount - 6; col++) {
              if (
                qrCode.isDark(row, col) &&
                !qrCode.isDark(row, col + 1) &&
                qrCode.isDark(row, col + 2) &&
                qrCode.isDark(row, col + 3) &&
                qrCode.isDark(row, col + 4) &&
                !qrCode.isDark(row, col + 5) &&
                qrCode.isDark(row, col + 6)
              ) {
                lostPoint += 40;
              }
            }
          }

          for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount - 6; row++) {
              if (
                qrCode.isDark(row, col) &&
                !qrCode.isDark(row + 1, col) &&
                qrCode.isDark(row + 2, col) &&
                qrCode.isDark(row + 3, col) &&
                qrCode.isDark(row + 4, col) &&
                !qrCode.isDark(row + 5, col) &&
                qrCode.isDark(row + 6, col)
              ) {
                lostPoint += 40;
              }
            }
          }

          // LEVEL4

          var darkCount = 0;

          for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount; row++) {
              if (qrCode.isDark(row, col)) {
                darkCount++;
              }
            }
          }

          var ratio =
            Math.abs((100 * darkCount) / moduleCount / moduleCount - 50) /
            5;
          lostPoint += ratio * 10;

          return lostPoint;
        },
      };

      module.exports = QRUtil;
    },
    "./index": function (module, require) {
      //---------------------------------------------------------------------
      // QRCode for JavaScript
      //
      // Copyright (c) 2009 Kazuhiko Arase
      //
      // URL: http://www.d-project.com/
      //
      // Licensed under the MIT license:
      //   http://www.opensource.org/licenses/mit-license.php
      //
      // The word "QR Code" is registered trademark of
      // DENSO WAVE INCORPORATED
      //   http://www.denso-wave.com/qrcode/faqpatent-e.html
      //
      //---------------------------------------------------------------------
      // Modified to work in node for this project (and some refactoring)
      //---------------------------------------------------------------------

      var QR8bitByte = require("./QR8bitByte");
      var QRUtil = require("./QRUtil");
      var QRPolynomial = require("./QRPolynomial");
      var QRRSBlock = require("./QRRSBlock");
      var QRBitBuffer = require("./QRBitBuffer");

      function QRCode(typeNumber, errorCorrectLevel) {
        this.typeNumber = typeNumber;
        this.errorCorrectLevel = errorCorrectLevel;
        this.modules = null;
        this.moduleCount = 0;
        this.dataCache = null;
        this.dataList = [];
      }

      QRCode.prototype = {
        addData: function (data) {
          var newData = new QR8bitByte(data);
          this.dataList.push(newData);
          this.dataCache = null;
        },

        isDark: function (row, col) {
          if (
            row < 0 ||
            this.moduleCount <= row ||
            col < 0 ||
            this.moduleCount <= col
          ) {
            throw new Error(row + "," + col);
          }
          return this.modules[row][col];
        },

        getModuleCount: function () {
          return this.moduleCount;
        },

        make: function () {
          // Calculate automatically typeNumber if provided is < 1
          if (this.typeNumber < 1) {
            var typeNumber = 1;
            for (typeNumber = 1; typeNumber < 40; typeNumber++) {
              var rsBlocks = QRRSBlock.getRSBlocks(
                typeNumber,
                this.errorCorrectLevel,
              );

              var buffer = new QRBitBuffer();
              var totalDataCount = 0;
              for (var i = 0; i < rsBlocks.length; i++) {
                totalDataCount += rsBlocks[i].dataCount;
              }

              for (var x = 0; x < this.dataList.length; x++) {
                var data = this.dataList[x];
                buffer.put(data.mode, 4);
                buffer.put(
                  data.getLength(),
                  QRUtil.getLengthInBits(data.mode, typeNumber),
                );
                data.write(buffer);
              }
              if (buffer.getLengthInBits() <= totalDataCount * 8) break;
            }
            this.typeNumber = typeNumber;
          }
          this.makeImpl(false, this.getBestMaskPattern());
        },

        makeImpl: function (test, maskPattern) {
          this.moduleCount = this.typeNumber * 4 + 17;
          this.modules = new Array(this.moduleCount);

          for (var row = 0; row < this.moduleCount; row++) {
            this.modules[row] = new Array(this.moduleCount);

            for (var col = 0; col < this.moduleCount; col++) {
              this.modules[row][col] = null; //(col + row) % 3;
            }
          }

          this.setupPositionProbePattern(0, 0);
          this.setupPositionProbePattern(this.moduleCount - 7, 0);
          this.setupPositionProbePattern(0, this.moduleCount - 7);
          this.setupPositionAdjustPattern();
          this.setupTimingPattern();
          this.setupTypeInfo(test, maskPattern);

          if (this.typeNumber >= 7) {
            this.setupTypeNumber(test);
          }

          if (this.dataCache === null) {
            this.dataCache = QRCode.createData(
              this.typeNumber,
              this.errorCorrectLevel,
              this.dataList,
            );
          }

          this.mapData(this.dataCache, maskPattern);
        },

        setupPositionProbePattern: function (row, col) {
          for (var r = -1; r <= 7; r++) {
            if (row + r <= -1 || this.moduleCount <= row + r) continue;

            for (var c = -1; c <= 7; c++) {
              if (col + c <= -1 || this.moduleCount <= col + c) continue;

              if (
                (0 <= r && r <= 6 && (c === 0 || c === 6)) ||
                (0 <= c && c <= 6 && (r === 0 || r === 6)) ||
                (2 <= r && r <= 4 && 2 <= c && c <= 4)
              ) {
                this.modules[row + r][col + c] = true;
              } else {
                this.modules[row + r][col + c] = false;
              }
            }
          }
        },

        getBestMaskPattern: function () {
          var minLostPoint = 0;
          var pattern = 0;

          for (var i = 0; i < 8; i++) {
            this.makeImpl(true, i);

            var lostPoint = QRUtil.getLostPoint(this);

            if (i === 0 || minLostPoint > lostPoint) {
              minLostPoint = lostPoint;
              pattern = i;
            }
          }

          return pattern;
        },

        createMovieClip: function (target_mc, instance_name, depth) {
          var qr_mc = target_mc.createEmptyMovieClip(
            instance_name,
            depth,
          );
          var cs = 1;

          this.make();

          for (var row = 0; row < this.modules.length; row++) {
            var y = row * cs;

            for (var col = 0; col < this.modules[row].length; col++) {
              var x = col * cs;
              var dark = this.modules[row][col];

              if (dark) {
                qr_mc.beginFill(0, 100);
                qr_mc.moveTo(x, y);
                qr_mc.lineTo(x + cs, y);
                qr_mc.lineTo(x + cs, y + cs);
                qr_mc.lineTo(x, y + cs);
                qr_mc.endFill();
              }
            }
          }

          return qr_mc;
        },

        setupTimingPattern: function () {
          for (var r = 8; r < this.moduleCount - 8; r++) {
            if (this.modules[r][6] !== null) {
              continue;
            }
            this.modules[r][6] = r % 2 === 0;
          }

          for (var c = 8; c < this.moduleCount - 8; c++) {
            if (this.modules[6][c] !== null) {
              continue;
            }
            this.modules[6][c] = c % 2 === 0;
          }
        },

        setupPositionAdjustPattern: function () {
          var pos = QRUtil.getPatternPosition(this.typeNumber);

          for (var i = 0; i < pos.length; i++) {
            for (var j = 0; j < pos.length; j++) {
              var row = pos[i];
              var col = pos[j];

              if (this.modules[row][col] !== null) {
                continue;
              }

              for (var r = -2; r <= 2; r++) {
                for (var c = -2; c <= 2; c++) {
                  if (
                    Math.abs(r) === 2 ||
                    Math.abs(c) === 2 ||
                    (r === 0 && c === 0)
                  ) {
                    this.modules[row + r][col + c] = true;
                  } else {
                    this.modules[row + r][col + c] = false;
                  }
                }
              }
            }
          }
        },

        setupTypeNumber: function (test) {
          var bits = QRUtil.getBCHTypeNumber(this.typeNumber);
          var mod;

          for (var i = 0; i < 18; i++) {
            mod = !test && ((bits >> i) & 1) === 1;
            this.modules[Math.floor(i / 3)][
              (i % 3) + this.moduleCount - 8 - 3
            ] = mod;
          }

          for (var x = 0; x < 18; x++) {
            mod = !test && ((bits >> x) & 1) === 1;
            this.modules[(x % 3) + this.moduleCount - 8 - 3][
              Math.floor(x / 3)
            ] = mod;
          }
        },

        setupTypeInfo: function (test, maskPattern) {
          var data = (this.errorCorrectLevel << 3) | maskPattern;
          var bits = QRUtil.getBCHTypeInfo(data);
          var mod;

          // vertical
          for (var v = 0; v < 15; v++) {
            mod = !test && ((bits >> v) & 1) === 1;

            if (v < 6) {
              this.modules[v][8] = mod;
            } else if (v < 8) {
              this.modules[v + 1][8] = mod;
            } else {
              this.modules[this.moduleCount - 15 + v][8] = mod;
            }
          }

          // horizontal
          for (var h = 0; h < 15; h++) {
            mod = !test && ((bits >> h) & 1) === 1;

            if (h < 8) {
              this.modules[8][this.moduleCount - h - 1] = mod;
            } else if (h < 9) {
              this.modules[8][15 - h - 1 + 1] = mod;
            } else {
              this.modules[8][15 - h - 1] = mod;
            }
          }

          // fixed module
          this.modules[this.moduleCount - 8][8] = !test;
        },

        mapData: function (data, maskPattern) {
          var inc = -1;
          var row = this.moduleCount - 1;
          var bitIndex = 7;
          var byteIndex = 0;

          for (var col = this.moduleCount - 1; col > 0; col -= 2) {
            if (col === 6) col--;

            while (true) {
              for (var c = 0; c < 2; c++) {
                if (this.modules[row][col - c] === null) {
                  var dark = false;

                  if (byteIndex < data.length) {
                    dark = ((data[byteIndex] >>> bitIndex) & 1) === 1;
                  }

                  var mask = QRUtil.getMask(maskPattern, row, col - c);

                  if (mask) {
                    dark = !dark;
                  }

                  this.modules[row][col - c] = dark;
                  bitIndex--;

                  if (bitIndex === -1) {
                    byteIndex++;
                    bitIndex = 7;
                  }
                }
              }

              row += inc;

              if (row < 0 || this.moduleCount <= row) {
                row -= inc;
                inc = -inc;
                break;
              }
            }
          }
        },
      };

      QRCode.PAD0 = 0xec;
      QRCode.PAD1 = 0x11;

      QRCode.createData = function (
        typeNumber,
        errorCorrectLevel,
        dataList,
      ) {
        var rsBlocks = QRRSBlock.getRSBlocks(
          typeNumber,
          errorCorrectLevel,
        );

        var buffer = new QRBitBuffer();

        for (var i = 0; i < dataList.length; i++) {
          var data = dataList[i];
          buffer.put(data.mode, 4);
          buffer.put(
            data.getLength(),
            QRUtil.getLengthInBits(data.mode, typeNumber),
          );
          data.write(buffer);
        }

        // calc num max data.
        var totalDataCount = 0;
        for (var x = 0; x < rsBlocks.length; x++) {
          totalDataCount += rsBlocks[x].dataCount;
        }

        if (buffer.getLengthInBits() > totalDataCount * 8) {
          throw new Error(
            "code length overflow. (" +
              buffer.getLengthInBits() +
              ">" +
              totalDataCount * 8 +
              ")",
          );
        }

        // end code
        if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
          buffer.put(0, 4);
        }

        // padding
        while (buffer.getLengthInBits() % 8 !== 0) {
          buffer.putBit(false);
        }

        // padding
        while (true) {
          if (buffer.getLengthInBits() >= totalDataCount * 8) {
            break;
          }
          buffer.put(QRCode.PAD0, 8);

          if (buffer.getLengthInBits() >= totalDataCount * 8) {
            break;
          }
          buffer.put(QRCode.PAD1, 8);
        }

        return QRCode.createBytes(buffer, rsBlocks);
      };

      QRCode.createBytes = function (buffer, rsBlocks) {
        var offset = 0;

        var maxDcCount = 0;
        var maxEcCount = 0;

        var dcdata = new Array(rsBlocks.length);
        var ecdata = new Array(rsBlocks.length);

        for (var r = 0; r < rsBlocks.length; r++) {
          var dcCount = rsBlocks[r].dataCount;
          var ecCount = rsBlocks[r].totalCount - dcCount;

          maxDcCount = Math.max(maxDcCount, dcCount);
          maxEcCount = Math.max(maxEcCount, ecCount);

          dcdata[r] = new Array(dcCount);

          for (var i = 0; i < dcdata[r].length; i++) {
            dcdata[r][i] = 0xff & buffer.buffer[i + offset];
          }
          offset += dcCount;

          var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
          var rawPoly = new QRPolynomial(
            dcdata[r],
            rsPoly.getLength() - 1,
          );

          var modPoly = rawPoly.mod(rsPoly);
          ecdata[r] = new Array(rsPoly.getLength() - 1);
          for (var x = 0; x < ecdata[r].length; x++) {
            var modIndex = x + modPoly.getLength() - ecdata[r].length;
            ecdata[r][x] = modIndex >= 0 ? modPoly.get(modIndex) : 0;
          }
        }

        var totalCodeCount = 0;
        for (var y = 0; y < rsBlocks.length; y++) {
          totalCodeCount += rsBlocks[y].totalCount;
        }

        var data = new Array(totalCodeCount);
        var index = 0;

        for (var z = 0; z < maxDcCount; z++) {
          for (var s = 0; s < rsBlocks.length; s++) {
            if (z < dcdata[s].length) {
              data[index++] = dcdata[s][z];
            }
          }
        }

        for (var xx = 0; xx < maxEcCount; xx++) {
          for (var t = 0; t < rsBlocks.length; t++) {
            if (xx < ecdata[t].length) {
              data[index++] = ecdata[t][xx];
            }
          }
        }

        return data;
      };

      module.exports = QRCode;
    },
  };
  const cache = {};
  function req(k) {
    if (cache[k]) return cache[k].exports;
    const m = (cache[k] = { exports: {} });
    mods[k](m, req);
    return m.exports;
  }
  return req("./index");
})();
("use strict");
const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
const icons = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.1a2.7 2.7 0 1 1 4.4 2.1c-1 .65-1.8 1.2-1.8 2.8m0 2.6h.01"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  qr: '<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h2v3h4m-6 3h4m2-9v2"/>',
  fuel: '<path d="M3 21h12M5 21V4h9v17M5 10h9m2-6 4 4v10c0 2-3 2-3 0v-4c0-1-1-2-3-2m4-6v4h2"/>',
  flask:
    '<path d="M9 3h6m-5 0v6L4.5 18c-.8 1.5.1 3 1.7 3h11.6c1.6 0 2.5-1.5 1.7-3L14 9V3m-6 12h8"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M5 15h4"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  phone:
    '<rect x="6.5" y="2" width="11" height="20" rx="2.2"/><path d="M11 18.5h2"/>',
};
icons.pin =
  '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0z"/><circle cx="12" cy="10" r="2.3"/>';
icons.bag =
  '<rect x="4" y="7" width="16" height="14" rx="3"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>';
function icon(name) {
  return (
    '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' +
    icons[name] +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.i)));
const profiles = {
  person: {
    label: "Persona natural",
    docLabel: "Cédula",
    name: "Nombre y apellido",
    email: "nombre@correo.com",
  },
  company: {
    label: "Empresa",
    docLabel: "RUC",
    name: "Nombre de la empresa",
    email: "compras@empresa.com",
  },
};
const initial = () => ({
  step: 0,
  amount: 20,
  qty: 1,
  kind: "person",
  doc: "",
  name: "",
  email: "",
  verified: false,
  method: "card",
  auth: false,
  paymentDetail: "",
  paid: false,
  ref: "",
  index: 1,
  guide: true,
});
let s = initial();
const labels = ["Certificado", "Tus datos", "Revisa tu pedido", "Pago"];
const prices = [10, 20, 50];
const price = (n) =>
  "USD " +
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
const total = () => price(s.amount * s.qty);
const profile = () => profiles[s.kind];
const displayName = () => s.name.trim() || "Sin indicar";
const displayEmail = () => s.email.trim() || "Sin indicar";
const btn = (txt, action, cl = "primary") =>
  '<button type="button" class="' +
  cl +
  '" data-action="' +
  action +
  '">' +
  txt +
  "</button>";
const pair = (k, v) =>
  "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>";
function field(id, label, placeholder, value = "", options = {}) {
  const attrs =
    (options.mode ? ' inputmode="' + options.mode + '"' : "") +
    (options.type ? ' type="' + options.type + '"' : ' type="text"');
  return (
    '<div class="field"><label class="label" for="' +
    id +
    '">' +
    label +
    '</label><div class="inputbox"><input id="' +
    id +
    '"' +
    attrs +
    ' autocomplete="off" spellcheck="false" placeholder="' +
    esc(placeholder) +
    '" value="' +
    esc(value) +
    '">' +
    (options.icon ? icon(options.icon) : "") +
    "</div></div>"
  );
}
function guideCopy() {
  if (s.paid)
    return [
      "Para regalar",
      "Descarga este QR o guarda todos los certificados juntos.",
    ];
  if (s.step === 0)
    return ["Cantidad", "Cada certificado tendrá su propio código QR."];
  if (s.step === 1)
    return [
      "Correo de entrega",
      "Aquí recibirás todos los certificados de este pedido.",
    ];
  if (s.step === 2)
    return [
      "Antes de pagar",
      "Revisa el correo. Puedes corregirlo con «Editar datos».",
    ];
  if (s.auth)
    return s.method === "yappy"
      ? [
          "Solicitud pendiente",
          "Aprueba el importe en la pantalla de Yappy.",
        ]
      : [
          "Último paso",
          "Comprueba el importe y la terminación de la tarjeta.",
        ];
  return s.method === "card"
    ? ["Tarjeta", "Escribe el nombre tal como aparece en la tarjeta."]
    : ["Yappy", "Usa el celular que tienes vinculado a Yappy."];
}
function heading(name, lead = "") {
  const [label, copy] = guideCopy();
  return (
    '<div class="topline"><div class="stephead"><span class="kicker">' +
    (s.paid ? "Compra completada" : "Paso " + (s.step + 1) + " de 4") +
    '</span></div><button class="tipbutton" data-action="toggleGuide" aria-controls="guide" aria-expanded="' +
    s.guide +
    '">' +
    icon("help") +
    'Ver guía</button></div><h2 id="formtitle" tabindex="-1">' +
    name +
    "</h2>" +
    (lead ? '<p class="desc">' + lead + "</p>" : "") +
    '<div class="guidewrap"><div class="guidebox" role="dialog" aria-label="Guía de este paso" id="guide" popover="manual" ><span class="guideicon">' +
    icon("info") +
    "</span><b>" +
    label +
    "</b><p>" +
    copy +
    '</p><button class="xbtn" aria-label="Cerrar guía" data-action="toggleGuide">×</button></div></div>'
  );
}
function actions(label, action = "next") {
  return (
    '<div class="stepActions">' +
    btn("Volver", "back", "ghost") +
    btn(label, action) +
    "</div>"
  );
}
function paymarks() {
  return '<div class="payment-marks">Medios de pago <span class="marks"><i class="visa">VISA</i><i class="mc" aria-label="Mastercard"></i><b class="yappy">Yappy</b></span></div>';
}
function updateTotal() {
  $("face").textContent = "$" + s.amount;
  $("sideQty").textContent =
    s.qty +
    " certificado" +
    (s.qty === 1 ? "" : "s") +
    " de USD " +
    s.amount;
  $("sideTotal").textContent = "Total USD " + s.amount * s.qty;
  if ($("quantity")) {
    $("quantity").textContent = s.qty;
    document.querySelector("[data-action=minus]").disabled = s.qty === 1;
    document.querySelector("[data-action=plus]").disabled = s.qty === 99;
  }
}
function progress() {
  $("steps").innerHTML = labels
    .map((label, i) => {
      const done = i < s.step || s.paid;
      return (
        '<div class="flowitem"><button class="steplink ' +
        (done ? "done" : "") +
        '" data-step="' +
        i +
        '" ' +
        (i >= s.step || s.paid ? "disabled " : "") +
        (i === s.step && !s.paid ? 'aria-current="step"' : "") +
        '><span class="num">' +
        (done ? icon("check") : i + 1) +
        "</span>" +
        label +
        "</button></div>"
      );
    })
    .join("");
}
function configure() {
  return (
    heading("Elige tu certificado") +
    '<fieldset><legend>Valor de cada certificado</legend><div class="presets">' +
    prices
      .map(
        (n) =>
          '<button class="preset" data-amount="' +
          n +
          '" aria-pressed="' +
          (n === s.amount) +
          '">$' +
          n +
          " <small>USD</small></button>",
      )
      .join("") +
    '</div></fieldset><div class="qtyrow"><div><span class="label">Cantidad de certificados</span><small>Todos con la misma denominación.</small></div><div class="counter">' +
    btn("−", "minus", "qbtn") +
    '<output id="quantity" aria-label="Cantidad"></output>' +
    btn("+", "plus", "qbtn") +
    "</div></div>" +
    btn("Continuar con mis datos", "next") +
    paymarks()
  );
}
function buyer() {
  const p = profile();
  return (
    heading("Tus datos") +
    '<div class="switch" role="group" aria-label="Tipo de comprador">' +
    Object.entries(profiles)
      .map(
        ([k, obj]) =>
          '<button data-kind="' +
          k +
          '" aria-pressed="' +
          (s.kind === k) +
          '">' +
          obj.label +
          "</button>",
      )
      .join("") +
    '</div><div class="quickrow"><span class="helpmeta">Datos de facturación y entrega</span>' +
    "" +
    '</div><div class="inputrow">' +
    field(
      "doc",
      p.docLabel + " del comprador",
      s.kind === "person" ? "Ej. 8-000-000" : "Ej. 000000-0-000000",
      s.doc,
    ) +
    btn("Consultar", "lookup", "ghost") +
    '</div><div id="lookupStatus" class="verified" role="status" ' +
    (s.verified ? "" : "hidden") +
    ">" +
    icon("check") +
    "Puedes revisar y completar el nombre a continuación.</div>" +
    field(
      "name",
      s.kind === "company" ? "Razón social" : "Nombre completo",
      p.name,
      s.name,
    ) +
    field("email", "Correo para recibir los QR", p.email, s.email, {
      mode: "email",
      icon: "mail",
    }) +
    actions("Revisar mi pedido")
  );
}
function review() {
  return (
    heading("Revisa tu pedido") +
    '<div class="paneTitle"><h3>Certificados digitales</h3><button class="linkbtn" data-step="0">Editar certificados</button></div><dl class="summaryList">' +
    pair("Formato", "Código QR por correo") +
    pair("Cantidad × valor", s.qty + " × " + price(s.amount)) +
    '</dl><div class="paneTitle"><h3>Comprador y entrega</h3><button class="linkbtn" data-step="1">Editar datos</button></div><dl class="summaryList">' +
    pair(profile().label, displayName()) +
    pair(profile().docLabel, s.doc.trim() || "Sin indicar") +
    pair("Correo de entrega", displayEmail()) +
    "</dl>" +
    actions("Continuar al pago")
  );
}
function gateway() {
  const y = s.method === "yappy";
  if (s.auth && y) return yappyRequest();
  if (s.auth)
    return (
      heading(y ? "Confirma con Yappy" : "Confirma tu pago") +
      '<div class="challenge"><span class="stamp">' +
      icon(y ? "phone" : "lock") +
      "</span><p>" +
      (y ? "Yappy" + s.paymentDetail : "Tarjeta" + s.paymentDetail) +
      '</p><h3 style="margin:6px 0">Petróleos Delta</h3><strong>' +
      total() +
      "</strong><p>" +
      s.qty +
      " certificado" +
      (s.qty > 1 ? "s" : "") +
      " · " +
      price(s.amount) +
      " c/u</p></div>" +
      '<div class="stepActions">' +
      btn("Cambiar pago", "cancel", "ghost") +
      btn(y ? "Confirmar con Yappy" : "Confirmar pago", "approve") +
      "</div>"
    );
  return (
    heading("Elige cómo pagar") +
    '<fieldset><legend>Método de pago</legend><div class="methods"><button data-method="card" class="method" aria-pressed="' +
    !y +
    '">' +
    icon("card") +
    'Tarjeta</button><button data-method="yappy" class="method" aria-pressed="' +
    y +
    '"><span class="yappy">Yappy</span></button></div></fieldset><div class="paymentgrid"><div class="actionbar"><b>' +
    (y ? "Pago con Yappy" : "Datos de la tarjeta") +
    "</b>" +
    "" +
    "</div>" +
    (y
      ? field("phone", "Celular asociado a Yappy", "Ej. 6000-0000", "", {
          mode: "tel",
          icon: "phone",
        }) +
        '<p class="secondary">Verifica el celular antes de continuar.</p>'
      : field(
          "holder",
          "Nombre del titular",
          "Como aparece en la tarjeta",
        ) +
        field("pan", "Número de tarjeta", "0000 0000 0000 0000", "", {
          mode: "numeric",
          icon: "card",
        }) +
        '<div class="cols2">' +
        field("expiry", "Vencimiento", "MM/AA") +
        field("cvc", "Código de seguridad", "CVV", "", {
          mode: "numeric",
          type: "password",
          icon: "lock",
        }) +
        "</div>") +
    "</div>" +
    actions(
      y ? "Solicitar pago con Yappy" : "Revisar pago con tarjeta",
      "pay",
    )
  );
}
function yappyRequest() {
  return (
    heading("Aprueba tu pago en Yappy") +
    '<div class="phone-stage"><div class="device" aria-label="Solicitud en el celular"><div class="device-notch" aria-hidden="true"></div>' +
    '<div class="appbar"><strong>Yappy</strong>' +
    icon("phone") +
    '</div><div class="phonebody">' +
    '<span class="pending" role="status">Pendiente de aprobación</span><div class="merchantlogo"><img alt="Delta" src="' +
    document.querySelector(".brandlogo").src +
    '"></div>' +
    '<h3>Petróleos Delta</h3><span class="merchantcaption">Solicitud de pago</span><strong class="phoneamount">' +
    total() +
    "</strong>" +
    '<div class="phonedetail"><span>Certificados</span><b>' +
    s.qty +
    " × USD " +
    s.amount +
    "</b></div>" +
    (s.paymentDetail
      ? '<div class="phonedetail"><span>Celular</span><b>' +
        s.paymentDetail.replace(" · ", "") +
        "</b></div>"
      : "") +
    btn("Aprobar en Yappy", "approve") +
    '</div><div class="homebar" aria-hidden="true"></div></div></div>' +
    '<div class="center">' +
    btn("Cambiar método de pago", "cancel", "linkbtn") +
    "</div>"
  );
}
function qr(i) {
  const q = new CertificateQr(3, 1);
  q.addData(code(i));
  q.make();
  const n = q.getModuleCount();
  let path = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (q.isDark(r, c))
        path += "M" + (c + 4) + " " + (r + 4) + "h1v1h-1z";
    }
  }
  return (
    '<svg class="qrv" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    (n + 8) +
    " " +
    (n + 8) +
    '" role="img" aria-label="Código QR del certificado" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#092b50" d="' +
    path +
    '"/></svg>'
  );
}
function code(i) {
  return "DC-" + s.ref + "-" + String(i).padStart(2, "0");
}
function receipt() {
  const title =
    s.qty === 1
      ? "Tu certificado está listo"
      : "Tus " + s.qty + " certificados están listos";
  const options = Array.from(
    { length: s.qty },
    (_, i) =>
      '<option value="' +
      (i + 1) +
      '" ' +
      (s.index === i + 1 ? "selected" : "") +
      ">Certificado " +
      (i + 1) +
      " de " +
      s.qty +
      "</option>",
  ).join("");
  const picker =
    s.qty > 1
      ? '<div class="qrpicker"><label for="pickQR">Ver certificado</label><select id="pickQR">' +
        options +
        "</select></div>"
      : "";
  return (
    '<div class="successflag">' +
    icon("check") +
    "Pago confirmado</div>" +
    heading(title) +
    '<div class="issued">' +
    picker +
    '<div class="issuedface"><div class="issuedtop"><img alt="Delta" src="' +
    document.querySelector(".brandlogo").src +
    '"><span>Certificado digital</span></div><div class="issuedmain"><div class="qrpaper">' +
    qr(s.index) +
    "</div><div><small>Combustible Delta</small><strong>" +
    price(s.amount) +
    "</strong><span>" +
    code(s.index) +
    "</span></div></div></div>" +
    '<div class="fileactions">' +
    btn(icon("download") + " Descargar este QR", "one") +
    (s.qty > 1
      ? btn("Guardar los " + s.qty + " juntos", "download", "ghost")
      : "") +
    '</div><p id="fileStatus" role="status"></p></div>' +
    '<details class="orderdetails"><summary>Detalle del pedido <span>DC-' +
    s.ref +
    '</span></summary><dl class="summaryList">' +
    pair("Comprador", displayName()) +
    pair("Correo de entrega", displayEmail()) +
    pair("Certificados", s.qty + " × " + price(s.amount)) +
    pair("Total aprobado", total()) +
    pair(
      "Medio de pago",
      (s.method === "card" ? "Tarjeta" : "Yappy") + s.paymentDetail,
    ) +
    "</dl><p>Recibirás la confirmación y, durante la próxima hora, un segundo correo con tus códigos QR.</p></details>" +
    '<div class="center">' +
    btn("Iniciar otra compra", "restart", "linkbtn") +
    "</div>"
  );
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function downloadOne() {
  const index = s.index,
    id = code(index),
    amount = price(s.amount),
    svg = qr(index).replace('class="qrv"', 'width="444" height="444"');
  const picture = new Image();
  picture.src =
    "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await picture.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 840;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f1f6f8";
  ctx.fillRect(0, 0, 720, 840);
  ctx.fillStyle = "#0c304e";
  ctx.fillRect(0, 0, 720, 150);
  ctx.drawImage(document.querySelector(".brandlogo"), 45, 37, 135, 70);
  ctx.fillStyle = "#fff";
  ctx.font = "600 23px Arial";
  ctx.textAlign = "right";
  ctx.fillText("CERTIFICADO DIGITAL", 668, 87);
  ctx.textAlign = "center";
  ctx.fillStyle = "#435f71";
  ctx.font = "25px Arial";
  ctx.fillText("Combustible Delta", 360, 213);
  ctx.fillStyle = "#0c304e";
  ctx.font = "bold 54px Arial";
  ctx.fillText(amount, 360, 278);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(picture, 138, 310, 444, 444);
  ctx.font = "24px monospace";
  ctx.fillText(id, 360, 800);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("PNG");
  saveFile(blob, "Certificado-Delta-" + id + ".png");
}
function download() {
  const lines = Array.from(
    { length: s.qty },
    (_, idx) =>
      "<article>" +
      qr(idx + 1) +
      "<div><small>CERTIFICADO DIGITAL</small><h2>" +
      price(s.amount) +
      "</h2><p>" +
      code(idx + 1) +
      "</p><small>Certificado " +
      (idx + 1) +
      " de " +
      s.qty +
      "</small></div></article>",
  ).join("");
  const doc =
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Delta · Certificados de regalo</title><style>body{max-width:760px;margin:30px auto;padding:0 18px;font:16px/1.45 Arial;color:#0a3155}header{background:#092b50;padding:18px;border-radius:10px}header img{width:78px}article{display:flex;align-items:center;gap:14px;border:1px dashed #98bace;border-radius:14px;padding:14px;margin:12px 0;break-inside:avoid}article svg{width:110px}h2,p{margin:4px 0}</style><header><img alt="Delta" src="' +
    document.querySelector(".brandlogo").src +
    '"></header><h1>Certificados digitales</h1><p>Pedido DC-' +
    s.ref +
    " · " +
    total() +
    "</p>" +
    lines +
    "</html>";
  saveFile(
    new Blob([doc], { type: "text/html;charset=utf-8" }),
    "Certificados-Delta-DC-" + s.ref + ".html",
  );
}
function render(focus = false) {
  progress();
  $("hero").classList.toggle("minihero", s.step > 0);
  $("content").classList.toggle("later", s.step > 0);
  $("content").classList.toggle("paid", s.paid);
  $("formpanel").innerHTML =
    '<div class="panelview">' +
    (s.paid ? receipt() : [configure, buyer, review, gateway][s.step]()) +
    "</div>";
  updateTotal();
  syncGuide();
  if (s.step === 0) {
    document
      .querySelector("[data-action=minus]")
      .setAttribute("aria-label", "Quitar un certificado");
    document
      .querySelector("[data-action=plus]")
      .setAttribute("aria-label", "Añadir un certificado");
  }
  if (focus) {
    $("formtitle").focus({ preventScroll: true });
    if (window.scrollY > 130)
      window.scrollTo({ top: 0, behavior: "instant" });
  }
}
function navigate(step) {
  s.step = step;
  s.guide = true;
  s.auth = false;
  render(true);
}
function positionGuide() {
  const tip = $("guide");
  if (!tip || !s.guide) return;
  const slot = document.querySelector(".guidewrap");
  const rect = slot.getBoundingClientRect();
  tip.style.width = rect.width + "px";
  tip.style.left = rect.left + "px";
  tip.style.top = rect.top + 4 + "px";
  slot.style.height = tip.offsetHeight + 14 + "px";
}
function syncGuide() {
  const tip = $("guide"),
    button = document.querySelector(".tipbutton");
  button.setAttribute("aria-expanded", String(s.guide));
  button.lastChild.textContent = s.guide ? "Ocultar guía" : "Ver guía";
  const panel = $("formpanel");
  const target = s.paid
    ? ".fileactions"
    : s.step === 0
      ? ".qtyrow"
      : s.step === 1
        ? "#email"
        : s.step === 2
          ? ".summaryList:last-of-type"
          : s.auth
            ? s.method === "yappy"
              ? ".phone-stage"
              : ".challenge"
            : s.method === "yappy"
              ? "#phone"
              : "#holder";
  const anchor = panel.querySelector(target);
  if (anchor) {
    const field = anchor.closest(".field") || anchor;
    field.after(panel.querySelector(".guidewrap"));
  }
  if (typeof tip.showPopover === "function") {
    if (s.guide) {
      if (!tip.matches(":popover-open")) tip.showPopover();
      positionGuide();
    } else {
      if (tip.matches(":popover-open")) tip.hidePopover();
      document.querySelector(".guidewrap").style.height = "0px";
    }
  } else {
    tip.removeAttribute("popover");
    tip.hidden = !s.guide;
  }
}
function toggleGuide() {
  s.guide = !s.guide;
  syncGuide();
  if (!s.guide) document.querySelector(".tipbutton").focus();
}
window.addEventListener("resize", positionGuide);
window.addEventListener("scroll", positionGuide, { passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && s.guide && !$("help").open) {
    toggleGuide();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "pickQR") {
    s.index = Number(e.target.value);
    render();
    $("pickQR").focus({ preventScroll: true });
  }
});
document.addEventListener("input", (e) => {
  const id = e.target.id;
  if (["doc", "name", "email"].includes(id)) {
    s[id] = e.target.value;
    if (id === "doc") {
      s.verified = false;
      $("lookupStatus").hidden = true;
    }
  }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.step !== undefined && !s.paid) {
    navigate(Number(d.step));
    return;
  }
  if (d.amount !== undefined) {
    s.amount = Number(d.amount);
    $("face").parentElement.animate?.(
      [
        { opacity: 0.5, transform: "translateY(3px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 180 },
    );
    document
      .querySelectorAll("[data-amount]")
      .forEach((el) =>
        el.setAttribute(
          "aria-pressed",
          String(Number(el.dataset.amount) === s.amount),
        ),
      );
    updateTotal();
    return;
  }
  if (d.kind && s.kind !== d.kind) {
    s.kind = d.kind;
    s.verified = false;
    s.doc = "";
    s.name = "";
    render();
    return;
  }
  if (d.method && s.method !== d.method) {
    s.method = d.method;
    s.guide = true;
    render();
    return;
  }

  switch (d.action) {
    case "help":
      $("help").showModal();
      break;
    case "closeHelp":
      $("help").close();
      break;
    case "toggleGuide":
      toggleGuide();
      break;
    case "minus":
    case "plus":
      s.qty = Math.min(
        99,
        Math.max(1, s.qty + (d.action === "plus" ? 1 : -1)),
      );
      updateTotal();
      break;
    case "lookup":
      if (!s.name.trim())
        s.name =
          s.kind === "person"
            ? "Cliente particular"
            : "Cliente corporativo";
      s.verified = true;
      render();
      $("name").focus();
      break;
    case "next":
      if (s.step < 3) navigate(s.step + 1);
      break;
    case "back":
      if (s.step > 0) navigate(s.step - 1);
      break;
    case "pay":
      {
        const digits = (
          s.method === "card" ? $("pan").value : $("phone").value
        ).replace(/[^0-9]/g, "");
        s.paymentDetail =
          digits.length >= 4 ? " · •••• " + digits.slice(-4) : "";
      }
      s.auth = true;
      s.guide = true;
      render(true);
      break;
    case "cancel":
      s.auth = false;
      s.guide = true;
      render(true);
      break;
    case "approve":
      if (!s.auth || s.paid) return;
      s.paid = true;
      s.auth = false;
      s.guide = true;
      s.ref = Array.from(crypto.getRandomValues(new Uint8Array(4)), (v) =>
        v.toString(16).padStart(2, "0"),
      )
        .join("")
        .toUpperCase();
      render(true);
      break;
    case "one":
      if (s.paid)
        downloadOne().catch(() => {
          if ($("fileStatus"))
            $("fileStatus").textContent =
              "No se pudo guardar el archivo. Vuelve a intentarlo.";
        });
      break;
    case "download":
      if (s.paid) download();
      break;
    case "restart":
      s = initial();
      render(true);
      break;
  }
});
render();