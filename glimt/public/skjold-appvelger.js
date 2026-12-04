/**
 * Skjold-appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre og panelet med tjenestene.
 *
 * Samme fil ligger i flere programmer (Backup, Stack, Glimt, Notat, Skriv, Media web). Hold dem like.
 * Listen kommer fra serveren: GET /api/apps → {cloud_url, apps: [{id, name, color, url|null, her?}]}.
 * Lenkene åpnes i samme fane. En flis uten adresse er nedtonet.
 *
 * Bruk:
 *   import { lagAppvelgerKnapp } from './skjold-appvelger.js';
 *   topplinje.append(lagAppvelgerKnapp({ endepunkt: '/api/apps' }));
 *
 * Fargene kan overstyres med CSS-variablene --sav-kort, --sav-kort2, --sav-kort3, --sav-linje, --sav-tekst,
 * --sav-dempet, --sav-aksent-bg og --sav-skygge. Tema: «auto» (følger systemet), «mork» eller «lys».
 */

/** Logoene (72 px). Konto har ingen egen logo og tegnes som en enkel flis. */
const LOGO = {
  musikk: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUNChP+hHP+a1okFBqzVUv/cF3PW05OKCm5ZFltNzXtemmpS0KHSUQ2HCGYQz2aU0zYc2YcEBiFPDg8IibSY1bObWJbMjNmLi57Q0BAHyN1QDwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA24iaVAAAAgHRSTlP///////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANmRiT8AAAGcSURBVHja7ddtkoMgDAbg8KEIiFq1trv3P+hqx+lUlmBQpr98D/AMRAMB4MqVr0T1tbqdRYTqS14wdq+VOKM0s8I5Z0u6VrtDirYjX8PWdDLVclry11q20BxTPakFuy1l2YZtYkZC8d9liUBL7u0UK76y/low6FUwhULScDrE2IhDPAmqcKi4oHSoyAXJTJACZ3NA5dJSqjTnoVc/id7kgQAGmQkC0PdMEIja5IHmostM0Ly/LhPk7+84NO+vywTBkwRZvgtJGrS3oqH6rJFEoSYO+f9Si0J9FJr8v7tGoUekRoF+0/gFiUKhDmH4BSlKBJpCPdtFLm3vs62QC58iMnL568CKbho5anVsGPGKJJaTdhn9AjHRmcvbm3xY9BaR8QmWfkGq+KRlqVC1N1RTIbU3/DUFCWr3x+KSAnWE8V1RoIkyH+t9qKZN2v/KlF4g5KRM+hW3a4pBLSSkx6EakqI+HxKfrapTn1nOhqBqOPBi02Phv9d+D74gm81Ua1oHR/PTvJ+iRio4E9eM3CyrGeBshJaVFnDlyjfyB9GJFE38JKXnAAAAAElFTkSuQmCC',
  media: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEXco9lyX6NVLKDhpFNPIFXu2p6SXKvdkSoRAGY6DKCjkqzYaQ3Y0OecWNrLecMAAKo3Cpx/AH9FB6qrZCirnczjN2T/ZJHioJU+IFxaKDCDHlWZaEeqkH3uRlr/0D//4F0yCZImBXg5C6Hw6f749f4AAADzR2/upjH4hw3vuEwYAVr4lRnyx3DwVXIbAWeuZ+vl3PjwtjXyxFEEAH4kBXjx2I0mBHn8WYWpedPRp/MAAP+3du3xd5H2l64sFGg5FZGUSc+oe03Kl/PqmyQmBHg5C6M6C6WiWNulW+WvltHfdhb1Z4z2fAT+yDL/10uladapiWutlYz4p7b11HQ5C6TfhiTDhvXVtfDyZXn4h6adU9a5S6q9VLCpglqzhdjEZbrNmtbPxeTsPWjuh5cqDFglBXclBHgmBHc3C580C502Cp05DKQ5C6NPKppSMpeJdrfBttnrpsjoumz/52/55ZH/85L++Kk6J3BHNXpYSIZlRI9kSaiViLe7h+Syps/BXLWTvg/lAAAAgHRSTlP//////////wlb//////8DmQIh//////////////////7+/v//AP////////////////8EKP/O////Af///////////5Eqzv////////////////+O/////////////////////1t6tBApz3qz/////////////////////////8z+dzEAAANpSURBVHja7djpU9pAGAbwBUHFo7WevZslWZGAoBBQlKsKeGBrRSpqW+t9gHettWrtv953iViMCSQknzp9IEyGmf3NPvuBDC8iYp4Q0m7Lpuwaksra2osLi0HFTz8hSW1KyUoWF5egx2S3YK8xhV1Yfgv5SXLfXnP2k8U9ATRC9lJ2plaHsaf2gABohCTB0RF7KgkI7Gh3X5cD0v4u7GiEFHQ6IBXICCJJu37InoRqWd0OSFmC9vJGQPk9ZGMMiQ21GQO1obwxUB4xBuU/pBk6OGQY82EMbsxwA1fMHKsFurRamy7nAj2X9Scn9eZQbth8w67Vx7RDTefW8wDEmkEI3iiX4yDHV5qhuXNrIDDvdp9mTjKRk1woVIQ4dupAM3QWsLoplMlEVkOhsRAnpqVqPwn0/SwAjrsuEokslUPV+8lCpxTaoBDi/qZyPykUoJCzrgcgNDb2qxziBo5iGqB5t8/prNtYWgpTaJW7l9yVOgi/PJt3nzqVIeh3qAr68G3eTR2AwuFHCwujU1JIsZ8s5KgLd4fT8hDHrZlUQg6HoyEcVobk+z2AfCKUTi9+HR2dXZGF5PpJoDc+Co1/XEyn+4sQK+ewMv0k0HufDzbkqgJxLHzdGasGjY8DNDQEkJdCrEI4UwXoC4VcrlvI651YYVllCFeEnHfQb4CGFRn2OsqogPorQ/C7YsJYBdTQP9TfqwxxLUdRjxqob5pCn73e5WHZVlMXPJY4EuitCog7/sl7HjhS6LVz0OHqqwDB4URlmAfQu8HB8T4KdfcCNCmFOLbpBy/HKEO9AE1OxiVQp2yrBxC+D32SQmumqMJ2qkET5dDAdbEVZjRAM9PgrFNodkBEWPZGbIUZtZCDQs1lEH2VWmF1TxERcvXN3EKtywBB7lphlc817HkB1RpmAHq13ttV3zoRb6XVbi4qt5JCGHssDY4OS8dM8zPLetdzSzxujjYNHJs2xe1UlhC+l6cWnt+0bPI8vXCU56MX0RKDGVwhEsjjoZendEO/weqCsEH5l6GgMU4QJYyBEmjLGGgLCYZ0CwqIGNItAf+yBSMggQ4QtvU723SAQBp39Do7jeKQRe95BwVxyOLXKYHjLw2iBB3tdoTSIApOifhrPvFtPywvH9YJiRr6BRPCvWHdLbWlzQomtu4YQv4AJtH1lAj69g0AAAAASUVORK5CYII=',
  bilder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUWFhgdHSEiISUODg8AAADIZFKuSpBWoZHVrmDWtmibQohtfeLSql5Uno5jqqtwgeq3llQpKSzddlq2UJAWFhhdq6jgeFriwW4mJil1NWdho48nJyssHCtXY7AeHiEmJihOKEdodthrhdfDXHLguGYdHR0kJCc2NjcyNC5GeG1llcmpV0jbwnEWFhclJSUpLUQ9Q3FLiXyQeEcfHyEeHiEnJypPNCyISD2XUULQaW7Xc2nchlzei2EZGRkVFRYUFBUeICYpHh8lIh80NDQrQDswTEc3WFI+aWFJLShXSjNNWJhTXqZoOjN3ZD5+s5qJPHi7V3m9YE3CW4PWlFwAAH8fHy8wMDMzM0QrMEo2PGZISEhBSXtRfZFOjoFmMFt/RTpmnrqTR16Ibr2TtpSjoImvuYfasF7gh17knmUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACMAq0iAAAAgHRSTlP+/v7+AP///////////////yb//9D///+P///M///MeP//////KVoo//////+PEv////+Tsa//////////Wnex////Dv////////////////////8CEFoP//8O//////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB6dkuYAAAMsSURBVHjardiHcqpAFAbgBRQBUQOiIVGjiTUaa3rv7abn9t7L+z/B3aVLE2H/mTiZncznObubEQ+IqXkVizXfyAUycAiiIDeEmBGg/9L0UghbgBliQRZs0Iey9zt7OopVPrVCzXUyIAQcWRdMqFkgQxaEsiDokLcTgNElCL2N0JeatVMFKpPRCoIpI0iIzMAIEJIj9qVkNQaEAoaCgCSABgYGpgHk6H0pvYECloKABLAwKDj68oIIPBDh4hA4IADCVeRwWnej0V1rWshZzjXP1mosfx0V2uBZhucZlm9NBTk3elTjGRi+NpoCctlmcoZVIXaGDA2BsBDhcoNCQG6Xh4gMAfL88vKCtFdE3m5+3Tj2h2yXcJiAGZ6NQ1edOEyH9IFsfZHDRAomkWqdmNAJ+RSP+0hu0EUihSpKJZatFW3Ftdx6QjaHWFYhmGUNYtgZw4lveUCOQz8aGtA884dRoZeGE++4Qy63x6goNc+yqsOIJrQZDIK351yrB0E11dm1QBtBIPUi6iVBaJZVGsuLEwqyQfriZ+3cEMTyLC+aUOc4OESAs5QiIWgFSrsm9HQFJkPmav+T2doKuyvqULX6vTgZAsa/6ovFTDqdQ8ePIEZUoepjlqY5bq4YEAJHpUwmuZSGySmt5fN5cWf7kVbCcfScP2Q88IJBJgnTzkEoDSvay4vb1SytO1Cq+EGWR+eSAiXbKsTkd55p2uJ4lOQNLanQnvhMZ7MWxxcaW7pRIShBqPZ3O5sNDI0vDTQIblPu9+xeldYhToMqASG9t2TyW+5+5V+Vtjmep+Zcg/cok1Gb+8nuWCH4+sVFoRDkxvc/lhQLSve/9A1CP3MV1+uIIK+Pl/5AsZba7R/62XsoEyDU4uBmMblYel954LgHb2UyhKx3fdR7kSz6/RU1GQoUChNEYYIoTBClQQQWJzpEGVABi0NJQMbiUF3QIHA4YB8ICxgcSurBL8cYHKqLvq4T0R1QVwYI0Z0DZRLRW4voUIev1SFLiP0ec6S6PvaZWnI62iBKWIvQV906GuuVpXCOdNCzDesEWZqaAVK37pj6QaqxKk3ToNTdt4wP/wOzSlZCxI4yfgAAAABJRU5ErkJggg==',
  drive: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUZEhAQDAvjd13phWUAAADwpYntlnjTh3PnfWD0tJqSZVrNe2fTclvXloZcMSimeW+LXFErGharhHtpNip0VEyZcmlVLCKnSDHakn0OCwoaEhG1kIYWEg1nSkSyVDw2Ihu3ZlEPCgoaEhG1WkTLbFYOCwoaEhAaEhA4JyJyQjeSRDKRa2IOCwsPCwobEhEbFBH3u6BPJhxfSUObPikRDQtmLSHjnIQqAAAkJAA/MCtAGRBdRD5xLh+iPymyjYTngV8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADnOjA0AAAAgHRSTlP+/v//Af//////////////////////////0ND/FP////9vrv//rjGI/////y2NUHH/////Sv//Bgf/////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHZSWbQAAAJ0SURBVHja1djZkqIwFIDhHBFRoEFEUGxEQBZ3e6aX2aff/60GXBOgIJLczE/K8iZfJeHCMqh7y02O4QxRNwuPiXufjW7M8QHkhh3dInRowZyoAwG5IWpdiEHJDDE0S66Qy+RkknuGvoWIsfD7CUoRc2kOJYhDSQalPKC0i1hP+nre6IC4dEApHyhFIR8oRDM+ECemKsBjYAxtnvX1PFatJfgxesYatZZg+zzC+msZLSHDGpHNoeUJbfVCGlS9DhrIItuOy/0yoBGSra01esLSLb3cuEkCY7iVJRHvSZfL6atmSJafClVAstYIjYeyVID0YSkKaD4eStPswfOzmYVhImiC5sPT5CmWVJFvQz20XmeQMh3gfVRAgl774sAw1xtFUQYvJ+Hy+TJVykm1Lw6QaW4UVRqQiVWQ3QStVV8aiKT0EamFIqW0NSBGBkW+IhbrlQ9pvCLnEmQOmdGyDFU0ENdALAfBHT1B/lIVqZIMwNd0/3pZ0dKjhHoLfG7hjDTT9Ca+2KNqRZwR+athazlE5+QrwqYSA9k2PSQsLgcC562RKzpDQv4IvfpPobiiMiTQ1QBNJksO0JcHILUGggv0SQlBDfSeQ33mFYHxPtl4Qp8iQTXqIDAmr16fqgyCWmjj9TsUNUOvdFCnCdpwguD3H6/DY2sAPzd8VgSgdf5TKGqEFlFHzZ76ofaXxFzkVEhmRLMgG5/iVEJg2FpTNrExiNEeuLRHb3ygN9R1eDhO9ueYy972GbTjAbn5BULA7gTnu5GY1YmvtzUO60lfoR2T5OywG62YbV/Y1VjQclFOULysa0XdGBzqursgfgBz4mCHXR/+A5eqVwOyuexmAAAAAElFTkSuQmCC',
  kontor: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEWbVChXXmBTZJ5vraJoms8hGwyLakQhGg1bNBphnWcll2zR6OgiHA0sMCY0V6ZnTjCT1MjSr4YvOlk8UDo6QVdIddCGqteBzavbfUQsio6vl3LWklwpPoY7woxVAACIPRaCurbcdTkXEwkjHQ0oIA8AAABKdexCa+aIqPkRDgeXtfs9ZuRzmPZy1ar6uInyeDdji/L6p3BZg/KH2rX1h0Unp3Hx9vvsay1+ofn4lVZRxpWyxfjJ1/ra4/uL47vk6/qiu/ous3xnyZoUEAj+w5YpIA8lJQw7ZdktuYNOKBH2nWIUEwcoJydRupF1yqfQZy78sXwwSJONytOt28YTDggYGiQmN3BIaVBtSSzM59oSDwg3W84jl2tDXEWIhU2Xw+qmd0/HWiTOmGr0gT4SDwcVEQgaITsmHg4lHg0qIRApIQ8kLUs3VrgzeLREZs1ZiGx3OhlrmGxzktBrpm2QucqO5sGwVye45NDailPKpXgUDwkSEQceKU8dlmYmHg0lHg7CwduTAAAAgHRSTlP//////yv/Tv////+T//////////////////////8D/////v7+AP////7/////////////////////////////////0v/PD/////8W//////////+r//////9s////////////yI3/ttVxp////////////////////y1z//8uiW/gMqYAAASxSURBVHjardiJV9pYFAfgBwi466hV2876EpMIiIHIIiogjCAiKOJurXtd66ij1tHW/utzXx4kYTFB4XdyFJX7ee8l6vGhISUJ6+nZDFtzZs5OrQm1GinM6SsQBTtNlEP2NzAyZS+BEmfsm3OWUKHnGbaOzFiLkLUuB6QEhRLHbJ05TshQO3nMsPW8bSfQM9uAPA+h33+yDEPot18MaQlZT+ADps6LPUkjO9OQ2BGZrP6wP9FxYzo6RieNgU6QbsPq62IYZPgMjKnJvg3q6O3t3d5eg5hMpn8g19fbb4DYbUs2OzAgkYS778Ikd9La66GOLC0OhyVpaWdnZ2mpu1sKj6y9CoKd4O07qZglh8MRjTocRFsyscrS9CGMMct2mXY/hAvMSNZRDNEc/Razqa9j3hBiu7p2991u9y8jxaiQqgk3fQbQ+gf33yQqFLM4qiRqmdeD8LrMuLUdxSwCTRll1u3IRhVw/lOgJkETFRJMWKcjm7sQTxGKZUogjXYzj3VG8yhQjCixUCjTFAwGhSqpGE4LNZMXzL24uAhQKBTKjmRjGRckGKymlQ2nhZhdoix6PJ59gEba2to2ul3FBINlXlPpcAgTgV7Y5iFKAZL8fn9kAgghKggK51IwuiWlHCntwG29PkeduX0LdESgqMslTsCDqckJh6LJ/QlmChTLEVbCYPahAH20hDIE2hBEUYSeJiYjoEaAU3sz45KUQMwuhcY/tvyWCUlS1nJDINELEQXHxORUJOKPFCzTixBQaM4zBxl/aJmdDUl56RYMV4TO5eVAcwFXaKnnZQhugPG5cZKHf2enQ982vt2KUC1EJ6f8kSl5LoA5eVqXOK8HsYOyM1aA8v1eDsJznNclD+b3g+YVCfVOB4JfRohCYwBlAGoCxkHn4ogGg01FYULRK5btugzC64BABgGaDsFPGoEm4QWT1yRyMidHzOlDzYMyNHoN0ID0J4GcPCeSNRUGc3GU69GHUgsKNJvfuIWJRNKJ0+nk4BUjW/fTvrhzfYi5p1DLtG86n7+FAhcdjHRCli4WOrqc14cwOihCvnxbv1xDbmwyWBunibnDAGr+a+zg4CDwudXny1ia5Bqep4MJGsfbiQ0gduFgdHQ08Bk68v34yqulRNOkzwhi7kdlCBzfp3c8D/1w1dJjBOF1FXoPEE8srnCpuTw3hFIK9Ol9klfDKaIMrRhC7AKBbAT66uTLQy2eu8CGEIOKEOz6pXA5YwhfEWgXGoKOaKpIqzVAKZgtgFpaf7QmnYrk5Eu58xogFm6AwIKtpbW101kaFUuu1ADBkgKBhT2EukzmS6WppBbkK3ddBcJXAVnau0fIZjKZzRdbW8my1nI1QbCkAMke+qM5BX+yVr6cr+Y6L7Y03a3WBGEkK1egYDxMA9r3VeCotvVluLIoXgkxqatUipHrlcjcCuF+zeW+V9bEq0G06oXPy+8qv9SOjvDrUv1b4CNkxw2JHaXjjXDiaTR01AjoCP5df2wElCYHCJv1O0/0bGS5Xme5eFpT577jyrGPtS4pblUPotLL9c2lORrbJE0Nv/463Cw/rEtvHtJ7v0ZBfqrCaCCgHp+WD4drDY4vPz2m1er/AUvmM0qWyF1OAAAAAElFTkSuQmCC',
  skriv: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUREy0MDSIAAAEKCx2Ihv6Vl/57dfxyaP2wtv2Bff6lqf4mJGc6N6skJFO7wvz2yWwTFTJBPbRJRMeeo/4TFTEdHExFQ5ALDCEsJyxpXvkKCx5URzm3llcLDCE9OJDbs2PDyv7/0W8LCCUTFTMTFTJAPJOReEuoilMLCx4TFTJCRWgTEzEgHlY5MTA5Om9QS7FQUY1cWrRmVT6CbEeEiNOSmM7Ho13L0v8TFTMiHio+QWVIPTVqWEB4ZERvbdp3d9nBnlsNDR4KDB8MDCQMDCMeID01OFddUt5gWtNhZZJiYrhwdKx8gbHku2YPBx4LCyANDSIcHBwQEBsXF0UAJCQfIEMzGUx+gNefptahptass9/QqmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADO5RUsAAAAgHRSTlP+/gH+////////////////zf///xn//8z//83//5T/////F3WQ////cK7/Tv///////////////yf//////////0yRKlD///////////8hbr4J/wsH/wr//////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuJHE8AAAMoSURBVHjarZiJdqIwFIZvjKLCoHQEpYBL1brUVutW2+m+77Pv8/7vMWERURAN6a9HEk7u5597CWIg5kru1CUJ1pYk1TvyLBpcTI0C4sJq8gIoEsZGffOC5DZEVluegQ4lYJB0OAXJTBxCkm3QzzYwqv7FAtWAWTUTdCixg8jkIFYHeAtLIEtvAZJk6MCbqANrzAyhNQoHq2uPdnZWk9ogreZkMh9WklZnGt2lJpO/d4g1iUj8M6lUJr9FVtLtuJKpkPf4lhH0UslYqrywcR4zrh5ZErST8ugDip7osRc0FiM7ek7N6TnyxHgvhk/xUSc3SvFzSo2iGdrnfdpHUTI94nO5HG9+5JwGP4pkKJfwK09tCcGvINA5vaFuIlBdaktPibgfE0/0qVPNxQN1/oPOEu7Gl6iLKWu2DERbt6dloD5l8c+Xgc4AUeY67SiePjtLz3qcQgmaRqa5PEDe06X6GcACl+ZspfuYqD/tcpxAUzYsJqdx6TwJxHkXlBSp6o96bqQNcg31EFX9sZIMBiUVygsSl7ikpSnI6ZUw5QWJ4cEOTW6boG2n8wCYdvVjIQgkYPobEvT8oB5EuGljcdMKLpmgktXcDCs9Wp7vjUXQBg6pPTLfaHZwGiZIud8kskFm616xSuYfjBw7yHzcdF6zBpEiiKII5hIB0hAUhNCSwdYja4iUXWVXFIhE0rA5yxQGwsL7OQk4ZHCoI2FjTgKKDHo3p8ggvAiy1xkVyKonBkXwSEE4JCb4pHMWz+mrqg9OT47V4O+GQvDpPV3fU61LyCGqg2Y5m93KZstNPQBVCATtDQ9esyTEaOjO96vDfwRy0Gw0D8jROPKFfIZigB1jK1u+MIwyiSk3T3X9pEHMXJweH5HUHR03yobfUhFuAhwNjYFKkq3qQ+PVnM0WMXMyDcZIVf0hN1ANTBJ2czVoGBfNhh6+lFChCrFi6AhsL3gczkFF8i/7YwExq1A1NxBa7KBP9t5IkZVTdDZZqgXmiTnbPtcaE+d6thFVZZhdUfZujVVbEU1pre8Lm3WxlobNywWvKzIYay3/rh/R5ZWmrc3BmnZ16Qn+DyCsT8kxUkNIAAAAAElFTkSuQmCC',
  notat: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUOJiMIGhjy+fcLIR0AAACFyrzV7OY0qJDF5d5RtaG+xcPc8OzR3doHGRYOKCRTxq0LGhV5hYMTODFwyLV32cMJJScYm4E1tZqO2ckIGRds0rtygH0umYRpu6oOKCQse2tFrJeM5dECDQsHGBYNKCNLs51te3kMJyMWRTwmZ1qBi4q54dkIGBUNKiQWVkoWZlYceWctS0UphnOMzcAGGxcOKCQbinQSlXsoOjgglX1OmIix3NMVKxoSTkI7vqIAACQJGhkAHz8jRT8hVUs8bWI/wqZda2lOdG1Oh3tir5+Zo6Gvt7bIzcwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADJK5+zAAAAgHRSTlP+/v//AP//////////zM3/Ff////8Z////k/////91/////3CQ//+u/////05O////////Jyf///////8S//8Hvgj//////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKb8LEIAAAKxSURBVHjatdgJc6IwFAfwFyJEazkWRYGq1VWrrkc9qr3bve/v/3k2EiqoHBGyf2ccGHw/kqfO6IPCLta0p2nAHU3rTa2gGnZM6wRkh7WsA8jIwjDqKQw9DSBzBlYArTXIEW39Blm5HCpZDDIGkDM9w4NakDutLbTW8kN0c1DoAYhYEliaCEizYApCMoWeGKgHAzHQADQxkCDm/wfnvL7L1Z+zpPxeIC4GXUgpOb/jW9PfNEi64lkSvjtPhT6kQxijfWhFHjNAGMzPix9KqESu3a5OhrD59aFZqcjea8sKc2qlDFv7aXc6HduDym0yjnVSIGQ2O3bHdhlEbsl4FeNI75KhIYVsH5LGpEZIjBMJ4dCKfnWq1WqlIr1Jcc4WwgcKffihhw/VECSN200pHtrVseLQKT28ZFA59QN5BOHwKaCRW3VdTggnQQvddV29mRfCyGzT9ehN9smW+6Xj9Nld0iB4cHVdLzGoSaLSVzggjJZbx4eUYlQUiQsahaDkHuFkaFbS9X7fh8pR4YRMout1H3qUo2KX+aDGt5d6m0F2JLRSYiC0/7YtX+rEhyQlKuzSRQz09oTQqB5ACfGgXSnytuYdIYwYNKvHrSgC8qu8A0D7GZI6IX6PKnvNKR5AB4X70LbbASRnh+j5kkJFnh6lQHguCELXRBD0zAVdHZYdQ2aDNIRAsBQE4TlpPIqAaLc3cpqjLDigGbltyMXgq1E8P8rZd8QBmfeNzfzSy2j0ZWhG/WpBPBC+vr/fzK9nlEDovRfEkWMI4eGzGXnTZEhFQqKKgj6CIwZyYCIGmoAhZG+qAQUhe3Pov+wbVcSCtgOEbn6o600iPuXenMNGGoW8/aYb88c++dqk3gSDKMPJt69gNGZ1My5K7b4eDOuMLJTaNY6mfpSaOOoJmKo6EyOo/geIfkoOXHjDNgAAAABJRU5ErkJggg==',
  glimt: 'data:image/png;base64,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',
  stack: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUUFBboxGqJhn4AAAANDRGNioI1MzFORCxzcGq+oVoSEhUTExYTExUTExQrKigTExRsamSyl1QTExbauWQODhEAACpDOyhIRkRUUk5kYl2GckOji05yYjskJAD30XBuXjqBfncAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABFjO1BAAAAgHRSTlP+//8A////////SNWnLv9x//+a/yQG/////////wf///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMFACbQAAAGVSURBVHja7ZjbkoMgDEAjAraAF6r1Utvd/f+vXHW3LZJOsZpHz5NlhjMgNCaB+M4tzY2GD9AmT2+P6XB/UAY+Rxvliao1mglTuSKlYTVaPUUKNqHuoo2eP9MgSvVWkU5H0fkEmzmNIgUEqEFkKEQmhhRISCGnEeVgaEQGNI3opYa7vBp7jL4nky7Z/2DiUi/RFEw4sJ92HL2U0Qwrg6JCsBlCNMCvkceXDS6I+YgCwEaI+v174lIg0QHgiEXJLtpFu2iTiNGIhn+/vyTRAfTIU8pQlGyFB5PAk9IXXcIhsikOLt0UC5P+6GKvaz8SPPCbas5Lvu1sF/10PLKb7bdowp4LOp/BJJl/BG1oXxKdT9QDdOhOsCwgSvDVOwIc0H1ngXu0WCR20S7aRZtENRZZnFgOZKF4ZL980ZVDIwROLEMByUs8y+l70bJ50lxkC0J2PcvN5ZssPqTiwRpicTWypqghK7PICj+yUvRMVRzTleskDYQzZUuDrslC1/aha0TFcbX6jZ8q1KxbsSrcrBtZ0z58zv4FFHAdDaVhEQkAAAAASUVORK5CYII=',
  backup: 'data:image/png;base64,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',
  cloud: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUUFRb29vILDA4zLB3KmD3bpUIiIiJXV1fExMHt7emhoZ5+fn04ODmlpaODg4Kbm5myhziAgH0jHxhKOyFkZGO6urjlrUOlfTXg4NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACiqVnjAAAAgHRSTlP/////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABKxF6wAAADfSURBVHja7ZbbDoIwDIbbAePUsXEQeP8ntYBojBAGJIZov5uGlXzpzf4VQBAE4fqozYMtysRqLs3NEJe662ouZG4NF22T3HeQGBELUJQiGoDKta2rAAxiSgoKbsZ+o6kSUzawL8VEqyCMojBQOuFPNhgupaco53+zabA30ThKxs1cRCIS0W+KnjGyJNoTI49gWxbtCDaAYojaFRFHbeEf2noe7FM0NXe9IWsiENGlRUsP5AER9chXDiYR8CXDno6IhiXC0ktEdlwijjOLTiOiL4rm1e88tXO1rPiCIPwhd9YCEb+Z4HitAAAAAElFTkSuQmCC',
};

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['glimt', 'Glimt'], ['stack', 'Stack'], ['backup', 'Backup'], ['cloud', 'Cloud'], ['konto', 'Konto'],
].map(([id, name]) => ({ id, name, url: null }));

const STIL = `
.sav-knapp{display:inline-grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;flex:none}
.sav-knapp:hover,.sav-knapp[aria-expanded="true"]{background:var(--sav-knapp-bg,rgba(127,127,127,.16))}
.sav-knapp:focus-visible{outline:2px solid #f0c46a;outline-offset:2px}
.sav-panel{--k:var(--sav-kort,#141415);--k2:var(--sav-kort2,#1b1b1d);--k3:var(--sav-kort3,#222225);--l:var(--sav-linje,#242426);
  --t:var(--sav-tekst,#f2f2ee);--d:var(--sav-dempet,#8b8b86);--a:var(--sav-aksent-bg,rgba(240,196,106,.16));--s:var(--sav-skygge,0 18px 50px rgba(0,0,0,.45));
  position:fixed;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px;border-radius:26px;
  background:var(--k);border:1px solid var(--l);box-shadow:var(--s);color:var(--t);font-family:Sora,system-ui,-apple-system,'Segoe UI',sans-serif;
  text-align:left;animation:sav-inn .12s ease-out}
.sav-panel[data-tema="lys"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);--l:var(--sav-linje,#e2e0d9);
  --t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));--s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}
@media (prefers-color-scheme:light){.sav-panel[data-tema="auto"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);
  --l:var(--sav-linje,#e2e0d9);--t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));
  --s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}}
@keyframes sav-inn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.sav-topp{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:18px;background:var(--k2)}
.sav-topp div{display:flex;flex-direction:column;line-height:1.35}
.sav-topp b{font-size:14.5px;font-weight:600}
.sav-topp small{font-size:12px;color:var(--d)}
.sav-prikk{flex:none;width:16px;height:16px;border-radius:50%;background:conic-gradient(from -36deg,#f0c46a 0 72deg,#e0705a 0 144deg,#b04a9a 0 216deg,#7a8cff 0 288deg,#5fb3a1 0)}
.sav-rutenett{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px;border-radius:18px;background:var(--k2)}
.sav-flis{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 4px 12px;border-radius:14px;color:var(--t);
  font-size:13px;font-weight:500;text-decoration:none;cursor:pointer;min-width:0}
.sav-flis span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sav-flis:hover{background:var(--k3)}
.sav-flis:focus-visible{outline:2px solid #f0c46a;outline-offset:-2px}
.sav-flis.her{background:var(--a)}
.sav-flis.av{opacity:.5;cursor:default}
.sav-flis.av:hover{background:none}
.sav-flis img,.sav-flis i{width:44px;height:44px;border-radius:12px;display:block}
.sav-flis i{background:linear-gradient(135deg,rgba(139,139,134,.45),#18181a 60%,#0b0b0c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);position:relative}
.sav-flis i::after{content:"";position:absolute;inset:0;background:no-repeat center/26px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='9 8 22 25' fill='none' stroke='%238b8b86' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5'/%3E%3C/svg%3E")}
.sav-fot{font-size:12.5px;line-height:1.5;color:var(--d);margin:10px 8px 4px}
`;

const RUTENETT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01"/></svg>';

function stil() {
  if (typeof document === 'undefined' || document.getElementById('skjold-appvelger-stil')) return;
  const s = document.createElement('style');
  s.id = 'skjold-appvelger-stil';
  s.textContent = STIL;
  document.head.append(s);
}

const el = (tag, attrs = {}, ...barn) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : String(v));
  e.append(...barn);
  return e;
};

const lagret = new Map();

/** Henter listen (huskes i ett minutt per endepunkt). */
async function hentListe(endepunkt, hent) {
  const l = lagret.get(endepunkt);
  if (l && Date.now() - l.at < 60_000) return l.svar;
  const svar = await (hent ? hent(endepunkt) : fetch(endepunkt, { credentials: 'same-origin', headers: { accept: 'application/json' } }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }));
  lagret.set(endepunkt, { at: Date.now(), svar });
  return svar;
}

/** Bygger panelet for en liste. */
function panel(svar, valg, lukk) {
  const apps = Array.isArray(svar?.apps) && svar.apps.length ? svar.apps : STANDARD;
  const p = el('div', { class: 'sav-panel', role: 'dialog', 'aria-label': 'Skjold-tjenestene', 'data-tema': (typeof valg.tema === 'function' ? valg.tema() : valg.tema) || 'auto' });
  p.append(el('div', { class: 'sav-topp' }, el('span', { class: 'sav-prikk' }),
    el('div', {}, el('b', {}, 'Skjold-tjenestene'), el('small', {}, svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : 'Henter …'))));
  const rutenett = el('div', { class: 'sav-rutenett' });
  for (const a of apps) {
    const bilde = LOGO[a.id] ? el('img', { src: LOGO[a.id], alt: '', width: 44, height: 44 }) : el('i', { 'aria-hidden': 'true' });
    const navn = el('span', {}, a.name || a.id);
    if (a.url) {
      const lenke = el('a', { class: `sav-flis${a.her ? ' her' : ''}`, href: a.url, title: a.description, 'aria-current': a.her ? 'page' : undefined }, bilde, navn);
      lenke.addEventListener('click', (e) => {
        if (valg.åpne) {
          e.preventDefault();
          lukk();
          valg.åpne(a);
        } else if (a.her) {
          // Tjenesten man står i: bare lukk panelet.
          e.preventDefault();
          lukk();
        }
      });
      rutenett.append(lenke);
    } else {
      rutenett.append(el('span', { class: 'sav-flis av', title: a.description ? `${a.description} – ikke tilgjengelig herfra` : undefined }, bilde, navn));
    }
  }
  p.append(rutenett);
  if (svar && !svar.cloud_url) p.append(el('p', { class: 'sav-fot' }, valg.fot || 'Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.'));
  return p;
}

/**
 * Lager rutenettknappen. Valg:
 * - endepunkt: adressen til listen (standard /api/apps)
 * - hent(endepunkt): egen henting (f.eks. med token); gir svaret som JSON
 * - åpne(app): eget valg for å åpne en tjeneste (standard: vanlig lenke i samme fane)
 * - tema: 'auto' | 'mork' | 'lys', eller en funksjon som gir et av dem (leses hver gang panelet åpnes)
 * - klasse: ekstra CSS-klasse på knappen
 * - fot: teksten nederst når serveren ikke er koblet til Skjold Cloud
 */
export function lagAppvelgerKnapp(valg = {}) {
  stil();
  const endepunkt = valg.endepunkt || '/api/apps';
  const knapp = el('button', { type: 'button', class: `sav-knapp${valg.klasse ? ` ${valg.klasse}` : ''}`, title: 'Skjold-tjenestene', 'aria-label': 'Skjold-tjenestene', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  knapp.innerHTML = RUTENETT;
  let åpen = null;
  let svar = null;
  const plasser = () => {
    if (!åpen) return;
    const r = knapp.getBoundingClientRect();
    const bredde = Math.min(340, window.innerWidth - 24);
    åpen.style.top = `${Math.round(r.bottom + 8)}px`;
    åpen.style.left = `${Math.round(Math.max(12, Math.min(r.right - bredde, window.innerWidth - bredde - 12)))}px`;
  };
  // Det som står i panelet nå (JSON), så vi bare tegner på nytt når lista faktisk er endret.
  let vist = '';
  const vis = () => {
    const nøkkel = JSON.stringify(svar);
    if (åpen && nøkkel === vist) return;
    const ny = panel(svar, valg, lukk);
    // Et panel som byttes ut mens det er åpent, skal ikke spille av åpne-animasjonen igjen (ga et lite hakk).
    if (åpen) { ny.style.animation = 'none'; åpen.replaceWith(ny); }
    else document.body.append(ny);
    åpen = ny;
    vist = nøkkel;
    plasser();
  };
  // Hent lista i forkant (når nettleseren er ledig), så den er klar første gang knappen trykkes.
  let forhånd = null;
  const hentForhånd = () => {
    if (forhånd) return forhånd;
    forhånd = hentListe(endepunkt, valg.hent).then((s) => { svar = s; return s; }).catch(() => null);
    return forhånd;
  };
  if (typeof window !== 'undefined') (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => void hentForhånd());
  const tast = (e) => {
    if (e.key === 'Escape') {
      lukk();
      knapp.focus();
    }
  };
  const klikk = (e) => {
    if (åpen && !åpen.contains(e.target) && !knapp.contains(e.target)) lukk();
  };
  function lukk() {
    if (!åpen) return;
    åpen.remove();
    åpen = null;
    vist = '';
    knapp.setAttribute('aria-expanded', 'false');
    window.removeEventListener('keydown', tast);
    window.removeEventListener('mousedown', klikk, true);
    window.removeEventListener('touchstart', klikk, true);
    window.removeEventListener('resize', plasser);
  }
  function åpne() {
    knapp.setAttribute('aria-expanded', 'true');
    vis();
    window.addEventListener('keydown', tast);
    window.addEventListener('mousedown', klikk, true);
    window.addEventListener('touchstart', klikk, true);
    window.addEventListener('resize', plasser);
    // Henter alltid på nytt (adressene kan ha endret seg), men tegner bare om svaret er annerledes.
    hentListe(endepunkt, valg.hent)
      .then((s) => (svar = s))
      .catch(() => { if (!svar) svar = { cloud_url: null, apps: STANDARD }; })
      .then(() => åpen && vis());
  }
  knapp.addEventListener('click', () => (åpen ? lukk() : åpne()));
  knapp.lukk = lukk;
  return knapp;
}

export default lagAppvelgerKnapp;
