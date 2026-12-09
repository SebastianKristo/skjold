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
  lab: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAACNFBMVEUhHxkgHhggHxkhHxgdHRcfHhggHhkfHRciIBokIhwmIhtWOzFhQDZgQDVgPzVhQTY8LSUsJB1cPjRgQDZfPzUyKCAeHRdKR0Cgm5KtqZ9rZ2AtJR6eYlPKemjcgW7phnPsh3TjhHHSfWq9dGNdPjQ5KyOralrNe2nfgm/qh3Prh3Phg3DQfGq1b15GMikxMCnAvLLx6+Hv6t/i3dJcWVIeHBYhHhgpIxw3KiJIMyq0a1rzi3fwinblhHBsRjo9LSUvJh8jIBogHxgrJB05KyRROC7HdGPyi3fxinbWfGpbPTM7LCQfHBZRTkfk39Ts59zr5tuMiH8hHhkcHRedX1D0jHfggW5CMCccHBYjIBm3bFzzjHfLd2UuJh48OjPQzMHw6+Du6d7q5dtsaWGfYFHggm5EMSi4bVzMd2UxJyBjYFjBvbPNyb+MiIArKSKeYFEuLCY0MitDMSglIRq3bVzqhnOsZ1edX1GeX1GhYVLafmzviXXohnLmhXHnhXHnhXLtiHXjg3BmQjdHMypJNCpONi3DcmEbHBYeHhglIRswJx8sJR6nZFXigm9TOS8fHRgkIRo1KSG+cF/QeWc/LyclIBsqIx2GVEe0a1vLdmXxi3bYfWukY1VPNy4zKCGSWk24bV3PeGfsiHTTemi7bl6bX1A+LiZ6TkKOWEqNV0mLVkiKVUiMVkmNVkqMV0pNNi2CU0aOV0qIVkgoIxwvJh4oIRs6LCMxJh4bFxIZFhITEg4UEw8OgEwVAAACW0lEQVRYw+3V91vTQBgH8HtDrwG0LjQOVOKoe6K4GsW6UrdWK0qpe+EWt0VRceEW996zONCiKP+cl4aUJDz2yd3xQ3/I9+kvl6f55O37NncIuXHjxo2bLAwAsNwmpD4mBuU4d8CTDkZeyxqQmJsnOqMA8jt19nUh8fm6dsNk3b1Hgb4u6NlL6t2nb788RxJAYf8BA4tkWR40eMhQDwLsHzZ8xEhZHjV6zNhx4ydMLJ40ucRRV6agqdOmzwgoM2eVzg4C8s5Bc+fNX6CGFi5aXLhk6bLlK4pXliBHNYUBr1odUdaUrU0NKCwAXlceVStiEojrN2zctHmLQ4gMGG+NKNu2S/qkyTp/R1TdWYkBwa7de/buczw4L95PKiJQuv8EqqjEWrEHDuaCs4IyQUQA0bmTAdIMin92Bogu2QpVebCRQ4c5oCNHjx03cuJkiBmKx6tPnTZSc0Zhr+jsudrzRi5cVDl6VHZJMhIs5+gRedfSF7Jk/C6UIWRvbYUEKyTQMeTOy9r4qyRj+/HWae/aFUy1F5Evi8Gr1wLK9Rt1oB+QN2/drldDd+7ewzQOwP0HDx9VRwKPn9Q/fSaRc+35i5evXkej8Tdv373HOTTQh4+fPicSiYYvX7+loO+NDQlt3fijlKrfILWd/WGBnBzms5+u2dbOWx5CJUFb9B/7/7XpMnUg3C6Mzs9kzJpkExuU/GXL72Y2KGZ3/vztEIg4LR0BaQ4/5Ncdbshw+Ctqdbghw+GF0g4X5Dc5PJDF4arI7PBAFocDsjrskM1hhuwOG4SS7RxGqKnZ7rT8AzZ3ogl78X55AAAAAElFTkSuQmCC',
  kalender: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAAAulBMVEW7MyK7RDPMd2a7VUS7RETMZlXuzMz/3d3/////7u7u3d3diIjMZmbdmYj/7t3uu7vdqpnMiHfdmZnuu6ruzLvu3cy7MzPMd3fMVVVmIiIREREiEREzMyIiIiIiIhFERDNEREQzMzNEMzOZiIjdzMyIiIh3d2a7qqru7t3d3czMu7uqmZlmZmbMzLuqqpl3d3eId3eZmYiIiHd3Zma7u6pmZlVVVVVVVUSqqqozIiJVRERmVVWZmZm7u7vEwAS1AAACiElEQVRYw+3W25qaMBAAYPDYwS2uu24PAwmiqIkKiAJ22+77v1YTTx+s4Er0pq1zoQG//CZhwkTT7vFPhV6TUW/Iz4bWrNWailCz1f4ERuehBdB60NtgwGfVIdXNjq5rerera/V2R39s64pSvd2TX92ubHa0x3bjBhCYLXhSdHKQ+dx/UZ3ZDvqi9/tyjXpNqClDxldN2z81o6c9d9WHJHrqTRG6bOrflKF73Da+3yg0vFFo1o3i/4Sw4JaMihBaNnmvUNsZDFxSaJVAiMORN87fsidTz2CMz8bOpZBgxhxgnr1HFz4wfz4KPAAeErwAQnTHHpgsB9ElAz6Rs3LnzGQR+RASzEr8KWM5CBfixno7DCSB+DX8CNoyjE/93IjQ9U2I96PAAWcmd/A8tPCMWZS4ZA45aCLc8NCVyh+j8xAm4YDIXMlDVM4mPXSV8wTPxnOQdUi4PETEE2ObI+RwlnFLn9ophLZnZiFbruBSAbJkT7Y49iSxXCRLAdr1PEJ0Ki4DqgBhBJknjlvohxK0EZsM4uF291MnkldKI7KoGBIzvXGSJmHAfW6eJNKFEL4GTMxuu3OM0XAGmfysBIkdNvEFJHbP/Ce6MhtU8mhH2elktUyGFHFzQWaXQ9a+gIlGeJpGVaBjyKwyBng1hKmYWUStqyEyBdN38XooFEm+ueSdfR7CxAD+67QgVYYSDl5aUNiqQUiWBsSDKgVSQr/fd0AnYMbILizap5Dc38SRL6CpQ6xMeUY75Gac0uLifwq5ySrwDQZiX734wTI9lEKy8Jk/ISVniIICuY5ns9lbLONNNnYrgm7M/NAuO4sUjYiSfOxTmKzWr+VMpYPWOeYvO/rdoTt0hyzrD2g7mrFZyKhMAAAAAElFTkSuQmCC',
  cloud: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUUFRb29vILDA4zLB3KmD3bpUIiIiJXV1fExMHt7emhoZ5+fn04ODmlpaODg4Kbm5myhziAgH0jHxhKOyFkZGO6urjlrUOlfTXg4NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACiqVnjAAAAgHRSTlP/////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABKxF6wAAADfSURBVHja7ZbbDoIwDIbbAePUsXEQeP8ntYBojBAGJIZov5uGlXzpzf4VQBAE4fqozYMtysRqLs3NEJe662ouZG4NF22T3HeQGBELUJQiGoDKta2rAAxiSgoKbsZ+o6kSUzawL8VEqyCMojBQOuFPNhgupaco53+zabA30ThKxs1cRCIS0W+KnjGyJNoTI49gWxbtCDaAYojaFRFHbeEf2noe7FM0NXe9IWsiENGlRUsP5AER9chXDiYR8CXDno6IhiXC0ktEdlwijjOLTiOiL4rm1e88tXO1rPiCIPwhd9YCEb+Z4HitAAAAAElFTkSuQmCC',
};

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['glimt', 'Glimt'], ['stack', 'Stack'], ['backup', 'Backup'], ['lab', 'Lab'], ['kalender', 'Kalender'], ['cloud', 'Cloud'], ['konto', 'Konto'],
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
